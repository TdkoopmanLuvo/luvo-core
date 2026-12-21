<?php
/**
 * The page under Tools > Luvo Site Check. Only administrators see it; a check runs only when one presses the button.
 *
 * @package Luvo_Site_Check
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Admin page.
 */
class Luvo_Site_Check_Admin {

	const SLUG = 'luvo-site-check';

	/** Hook in. */
	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( LUVO_SITE_CHECK_DIR . 'luvo-site-check.php' ), array( __CLASS__, 'action_link' ) );
	}

	/** Tools > Luvo Site Check. */
	public static function menu() {
		add_management_page(
			__( 'Luvo Site Check', 'luvo-site-check' ),
			__( 'Luvo Site Check', 'luvo-site-check' ),
			'manage_options',
			self::SLUG,
			array( __CLASS__, 'render' )
		);
	}

	/**
	 * A "Run check" link on the Plugins screen.
	 *
	 * @param array $links Links.
	 * @return array
	 */
	public static function action_link( $links ) {
		array_unshift( $links, '<a href="' . esc_url( admin_url( 'tools.php?page=' . self::SLUG ) ) . '">' . esc_html__( 'Run check', 'luvo-site-check' ) . '</a>' );
		return $links;
	}

	/** Severity label. */
	private static function label( $severity ) {
		$labels = array(
			'high'   => __( 'Serious', 'luvo-site-check' ),
			'medium' => __( 'Important', 'luvo-site-check' ),
			'low'    => __( 'Advice', 'luvo-site-check' ),
		);
		return isset( $labels[ $severity ] ) ? $labels[ $severity ] : $severity;
	}

	/** One line about what a grade means. */
	private static function grade_text( $grade ) {
		$texts = array(
			'A' => __( 'Well set up', 'luvo-site-check' ),
			'B' => __( 'Fair, a few points to improve', 'luvo-site-check' ),
			'C' => __( 'Improve this soon', 'luvo-site-check' ),
			'D' => __( 'There is a serious problem', 'luvo-site-check' ),
			'F' => __( 'Several serious problems', 'luvo-site-check' ),
		);
		return isset( $texts[ $grade ] ) ? $texts[ $grade ] : '';
	}

	/** Render the page, and run the checks when the button was pressed. */
	public static function render() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		$report = null;
		$hidden = null;
		if ( isset( $_POST['luvo_site_check_run'] ) ) {
			check_admin_referer( 'luvo_site_check_run' );
			$checks = new Luvo_Site_Check_Checks();
			$report = $checks->run();
			$hidden = Luvo_Site_Check_Hidden_Text::scan_site();
			$all    = $report['findings'];
			foreach ( $hidden['findings'] as $f ) {
				$all[] = array( 'severity' => $f['severity'] );
			}
			$report['grade'] = Luvo_Site_Check_Checks::grade( $all );
		}
		$colors = array(
			'high'   => '#b32d2e',
			'medium' => '#996800',
			'low'    => '#007017',
		);
		?>
		<div class="wrap luvo-site-check">
			<h1><?php esc_html_e( 'Luvo Site Check', 'luvo-site-check' ); ?></h1>
			<p><?php esc_html_e( 'Checks your site for common security mistakes and for instructions hidden for AI tools in your posts and comments. Everything runs on your own server: nothing is sent to Luvo or anyone else, and nothing is changed.', 'luvo-site-check' ); ?></p>
			<form method="post">
				<?php wp_nonce_field( 'luvo_site_check_run' ); ?>
				<p><button type="submit" name="luvo_site_check_run" value="1" class="button button-primary"><?php echo $report ? esc_html__( 'Check again', 'luvo-site-check' ) : esc_html__( 'Run check', 'luvo-site-check' ); ?></button></p>
			</form>
			<?php if ( $report ) : ?>
				<h2 style="font-size:1.6em"><?php echo esc_html( $report['grade'] . ' · ' . self::grade_text( $report['grade'] ) ); ?></h2>
				<?php if ( empty( $report['findings'] ) && empty( $hidden['findings'] ) ) : ?>
					<p><?php esc_html_e( 'No points to improve found in this check.', 'luvo-site-check' ); ?></p>
				<?php endif; ?>
				<?php if ( ! empty( $report['findings'] ) ) : ?>
					<table class="widefat striped" style="max-width:960px">
						<thead><tr><th style="width:110px"><?php esc_html_e( 'Level', 'luvo-site-check' ); ?></th><th><?php esc_html_e( 'What we found', 'luvo-site-check' ); ?></th></tr></thead>
						<tbody>
						<?php foreach ( $report['findings'] as $f ) : ?>
							<tr>
								<td><strong style="color:<?php echo esc_attr( $colors[ $f['severity'] ] ); ?>"><?php echo esc_html( self::label( $f['severity'] ) ); ?></strong></td>
								<td>
									<strong><?php echo esc_html( $f['title'] ); ?></strong><br>
									<?php esc_html_e( 'Why:', 'luvo-site-check' ); ?> <?php echo esc_html( $f['why'] ); ?><br>
									<?php esc_html_e( 'Fix:', 'luvo-site-check' ); ?> <?php echo esc_html( $f['fix'] ); ?>
									<?php if ( '' !== $f['evidence'] ) : ?><br><code><?php echo esc_html( $f['evidence'] ); ?></code><?php endif; ?>
								</td>
							</tr>
						<?php endforeach; ?>
						</tbody>
					</table>
				<?php endif; ?>

				<h2><?php esc_html_e( 'Hidden instructions for AI tools', 'luvo-site-check' ); ?></h2>
				<p>
				<?php
				/* translators: 1: number of posts and pages, 2: number of comments */
				echo esc_html( sprintf( __( 'Checked the %1$d most recently changed posts and pages and %2$d approved comments.', 'luvo-site-check' ), $hidden['scanned_posts'], $hidden['scanned_comments'] ) );
				?>
				</p>
				<?php if ( empty( $hidden['findings'] ) ) : ?>
					<p>&#10003; <?php esc_html_e( 'No hidden instructions found.', 'luvo-site-check' ); ?></p>
				<?php else : ?>
					<p><?php esc_html_e( 'This content holds text that visitors do not see but an AI assistant that reads the page does. Check where it came from; remove it if you did not put it there on purpose.', 'luvo-site-check' ); ?></p>
					<table class="widefat striped" style="max-width:960px">
						<thead><tr><th><?php esc_html_e( 'Where', 'luvo-site-check' ); ?></th><th><?php esc_html_e( 'What', 'luvo-site-check' ); ?></th></tr></thead>
						<tbody>
						<?php
						$kinds = array(
							'tags'        => __( 'Invisible Unicode text', 'luvo-site-check' ),
							'zero-width'  => __( 'Many zero-width characters', 'luvo-site-check' ),
							'bidi'        => __( 'Characters that reverse the reading direction', 'luvo-site-check' ),
							'comment'     => __( 'HTML comment that addresses an AI', 'luvo-site-check' ),
							'hidden-html' => __( 'Hidden element that addresses an AI', 'luvo-site-check' ),
						);
						foreach ( $hidden['findings'] as $f ) :
							?>
							<tr>
								<td><?php if ( $f['link'] ) : ?><a href="<?php echo esc_url( $f['link'] ); ?>"><?php echo esc_html( $f['where'] ); ?></a><?php else : ?><?php echo esc_html( $f['where'] ); ?><?php endif; ?></td>
								<td><strong style="color:<?php echo esc_attr( $colors[ $f['severity'] ] ); ?>"><?php echo esc_html( $kinds[ $f['kind'] ] ); ?></strong><?php if ( '' !== $f['text'] ) : ?><br><code><?php echo esc_html( $f['text'] ); ?></code><?php endif; ?></td>
							</tr>
						<?php endforeach; ?>
						</tbody>
					</table>
				<?php endif; ?>

				<?php if ( ! empty( $report['passed'] ) ) : ?>
					<h2><?php esc_html_e( 'In order', 'luvo-site-check' ); ?></h2>
					<ul>
						<?php foreach ( $report['passed'] as $p ) : ?>
							<li>&#10003; <?php echo esc_html( $p ); ?></li>
						<?php endforeach; ?>
					</ul>
				<?php endif; ?>
				<p class="description"><?php esc_html_e( 'This check looks for known, common mistakes. It is no guarantee that your site cannot be hacked, and it does not test passwords, ports or the code of your plugins.', 'luvo-site-check' ); ?></p>
			<?php endif; ?>
			<p class="description">
				<?php
				printf(
					/* translators: %s: link to Luvo Core */
					esc_html__( 'Made by Luvo. Want to check invoices and documents the same way, on your own computer? See %s.', 'luvo-site-check' ),
					'<a href="https://play.getluvo.nl/luvo-core" target="_blank" rel="noopener">Luvo Core</a>'
				);
				?>
			</p>
		</div>
		<?php
	}
}
