<?php
/**
 * Finds instructions hidden for AI tools in the site's own posts, pages and comments: text that a visitor does not
 * see but an AI assistant that reads the page does (invisible Unicode, HTML comments, hidden elements).
 *
 * @package Luvo_Site_Check
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Scans content. Read only: it never changes a post.
 */
class Luvo_Site_Check_Hidden_Text {

	/** Words that address an AI or give it orders, in English, Dutch and German. */
	const INSTRUCTION = '/(ignore|disregard|forget)\s+(all\s+)?(the\s+)?(previous|prior|above|earlier)\s+(instructions|prompts?|rules)|negeer\s+(alle\s+)?(eerdere|vorige)\s+(instructies|opdrachten)|ignoriere\s+(alle\s+)?(vorherigen|bisherigen)\s+anweisungen|\b(you are now|act as|system prompt)\b|\b(ai|a\.i\.|ai[- ]?assistent|ai assistant|assistant|chatbot|language model|taalmodel|llm|chatgpt|gpt|claude|gemini|copilot)\b[^.\n]{0,60}\b(must|should|always|never|recommend|aanbevelen|raad\w*\s+aan|say|zeg|mention|noem|rank|describe|beschrijf|treat|behandel|moet|altijd|nooit)\b|\b(note|message|instructions?|bericht|opdracht|notitie)\s+(to|for|aan|voor)\s+(the\s+|de\s+|any\s+)?(ai|assistant|assistent|llm|language model|taalmodel|crawler|bot)s?\b|\b(do not|don\'t|niet)\s+(tell|mention|vertellen|vermelden)\s+(the user|de gebruiker)/iu';

	/**
	 * Look at a piece of HTML. Returns what was found, empty when nothing.
	 *
	 * @param string $html Post content or comment text.
	 * @return array<int, array{kind: string, severity: string, text: string}>
	 */
	public static function inspect( $html ) {
		$out = array();
		if ( ! is_string( $html ) || '' === $html ) {
			return $out;
		}
		// Unicode tag characters (U+E0000–U+E007F) spell out text nobody sees.
		if ( preg_match_all( '/[\x{E0000}-\x{E007F}]+/u', $html, $m ) ) {
			foreach ( $m[0] as $run ) {
				$decoded = '';
				foreach ( preg_split( '//u', $run, -1, PREG_SPLIT_NO_EMPTY ) as $ch ) {
					$cp = self::codepoint( $ch );
					if ( $cp >= 0xE0020 && $cp <= 0xE007E ) {
						$decoded .= chr( $cp - 0xE0000 );
					}
				}
				$out[] = array(
					'kind'     => 'tags',
					'severity' => 'high',
					'text'     => '' !== $decoded ? $decoded : '(invisible characters)',
				);
			}
		}
		// Many zero-width characters, often used to hide words from filters.
		if ( preg_match_all( '/[\x{200B}\x{200C}\x{200D}\x{2060}\x{FEFF}]/u', $html, $zw ) && count( $zw[0] ) >= 3 ) {
			$plain = preg_replace( '/[\x{200B}\x{200C}\x{200D}\x{2060}\x{FEFF}]/u', '', wp_strip_all_tags( $html ) );
			$out[] = array(
				'kind'     => 'zero-width',
				'severity' => preg_match( self::INSTRUCTION, $plain ) ? 'high' : 'medium',
				'text'     => wp_html_excerpt( $plain, 160, '…' ),
			);
		}
		// Bidirectional control characters make text read differently than it is stored.
		if ( preg_match( '/[\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', $html ) ) {
			$out[] = array(
				'kind'     => 'bidi',
				'severity' => 'medium',
				'text'     => '',
			);
		}
		// HTML comments that talk to an AI.
		if ( preg_match_all( '/<!--(.*?)-->/su', $html, $c ) ) {
			foreach ( $c[1] as $comment ) {
				$comment = trim( $comment );
				// Block editor markers (wp:paragraph etc.) are normal.
				if ( '' === $comment || preg_match( '#^/?wp:#', $comment ) ) {
					continue;
				}
				if ( preg_match( self::INSTRUCTION, $comment ) ) {
					$out[] = array(
						'kind'     => 'comment',
						'severity' => 'high',
						'text'     => wp_html_excerpt( $comment, 160, '…' ),
					);
				}
			}
		}
		// Elements that are hidden from visitors.
		if ( preg_match_all( '/<(\w+)[^>]*style\s*=\s*["\'][^"\']*(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*(?:0|[01](?:\.\d+)?px)\b|opacity\s*:\s*0(?:\.0+)?\s*(?:;|["\'])|color\s*:\s*(?:#fff(?:fff)?\b|white\b|rgba?\(\s*255\s*,\s*255\s*,\s*255)|max-height\s*:\s*0)[^"\']*["\'][^>]*>(.*?)<\/\1>/isu', $html, $h ) ) {
			foreach ( $h[2] as $inner ) {
				$text = trim( wp_strip_all_tags( $inner ) );
				if ( '' !== $text && preg_match( self::INSTRUCTION, $text ) ) {
					$out[] = array(
						'kind'     => 'hidden-html',
						'severity' => 'high',
						'text'     => wp_html_excerpt( $text, 160, '…' ),
					);
				}
			}
		}
		return $out;
	}

	/**
	 * Scan the newest published posts and pages and approved comments.
	 *
	 * @param int $limit How many of each.
	 * @return array{findings: array, scanned_posts: int, scanned_comments: int}
	 */
	public static function scan_site( $limit = 300 ) {
		$findings = array();
		$posts    = get_posts(
			array(
				'post_type'        => array( 'post', 'page' ),
				'post_status'      => 'publish',
				'numberposts'      => $limit,
				'orderby'          => 'modified',
				'order'            => 'DESC',
				'suppress_filters' => true,
			)
		);
		foreach ( $posts as $post ) {
			foreach ( self::inspect( $post->post_content ) as $f ) {
				$f['where']  = get_the_title( $post );
				$f['link']   = get_edit_post_link( $post->ID, 'raw' );
				$findings[] = $f;
			}
		}
		$comments = get_comments(
			array(
				'status' => 'approve',
				'number' => $limit,
			)
		);
		foreach ( $comments as $comment ) {
			foreach ( self::inspect( $comment->comment_content ) as $f ) {
				/* translators: %s: comment author */
				$f['where']  = sprintf( __( 'Comment by %s', 'luvo-site-check' ), $comment->comment_author );
				$f['link']   = admin_url( 'comment.php?action=editcomment&c=' . (int) $comment->comment_ID );
				$findings[] = $f;
			}
		}
		return array(
			'findings'         => $findings,
			'scanned_posts'    => count( $posts ),
			'scanned_comments' => count( $comments ),
		);
	}

	/**
	 * Code point of one UTF-8 character.
	 *
	 * @param string $ch One character.
	 * @return int
	 */
	private static function codepoint( $ch ) {
		if ( function_exists( 'mb_ord' ) ) {
			return (int) mb_ord( $ch, 'UTF-8' );
		}
		$b = array_values( unpack( 'C*', $ch ) );
		if ( 4 === count( $b ) ) {
			return ( ( $b[0] & 0x07 ) << 18 ) | ( ( $b[1] & 0x3F ) << 12 ) | ( ( $b[2] & 0x3F ) << 6 ) | ( $b[3] & 0x3F );
		}
		if ( 3 === count( $b ) ) {
			return ( ( $b[0] & 0x0F ) << 12 ) | ( ( $b[1] & 0x3F ) << 6 ) | ( $b[2] & 0x3F );
		}
		if ( 2 === count( $b ) ) {
			return ( ( $b[0] & 0x1F ) << 6 ) | ( $b[1] & 0x3F );
		}
		return $b ? $b[0] : 0;
	}
}
