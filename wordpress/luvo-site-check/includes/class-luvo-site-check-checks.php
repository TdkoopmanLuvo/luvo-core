<?php
/**
 * The site checks. Everything runs on this server: it reads files and settings directly and asks its own site
 * (loopback requests to home_url) for headers. It contacts no other server.
 *
 * @package Luvo_Site_Check
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Runs all checks and returns a report: grade, findings (most serious first) and what passed.
 */
class Luvo_Site_Check_Checks {

	/** End of security support per PHP version (php.net/supported-versions). */
	const PHP_END_OF_SUPPORT = array(
		'7.4' => '2022-11-28',
		'8.0' => '2023-11-26',
		'8.1' => '2025-12-31',
		'8.2' => '2026-12-31',
		'8.3' => '2027-12-31',
		'8.4' => '2028-12-31',
		'8.5' => '2029-12-31',
	);

	/** @var array<int, array<string, string>> */
	private $findings = array();

	/** @var array<int, string> */
	private $passed = array();

	/**
	 * Run every check.
	 *
	 * @return array{grade: string, findings: array, passed: array, checked_at: int}
	 */
	public function run() {
		$this->findings = array();
		$this->passed   = array();

		$home = home_url( '/' );
		$page = $this->fetch( $home );

		$this->check_https( $home, $page );
		$this->check_certificate( $home );
		$this->check_redirect( $home );
		if ( is_array( $page ) ) {
			$this->check_headers( $page, 'https' === wp_parse_url( $home, PHP_URL_SCHEME ) );
		}
		$this->check_exposed_files();
		$this->check_directory_listing();
		$this->check_software();
		$this->check_settings();

		$order = array(
			'high'   => 0,
			'medium' => 1,
			'low'    => 2,
		);
		usort(
			$this->findings,
			static function ( $a, $b ) use ( $order ) {
				return $order[ $a['severity'] ] - $order[ $b['severity'] ];
			}
		);

		return array(
			'grade'      => self::grade( $this->findings ),
			'findings'   => $this->findings,
			'passed'     => $this->passed,
			'checked_at' => time(),
		);
	}

	/**
	 * A–F from the number of high and medium findings.
	 *
	 * @param array $findings Findings.
	 * @return string
	 */
	public static function grade( $findings ) {
		$high   = 0;
		$medium = 0;
		foreach ( $findings as $f ) {
			if ( 'high' === $f['severity'] ) {
				++$high;
			} elseif ( 'medium' === $f['severity'] ) {
				++$medium;
			}
		}
		if ( $high >= 2 ) {
			return 'F';
		}
		if ( 1 === $high ) {
			return 'D';
		}
		if ( $medium >= 3 ) {
			return 'C';
		}
		if ( $medium >= 1 ) {
			return 'B';
		}
		return 'A';
	}

	/**
	 * Add a finding.
	 *
	 * @param string $id       Stable id.
	 * @param string $severity high, medium or low.
	 * @param string $title    What is wrong.
	 * @param string $why      Why it matters.
	 * @param string $fix      How to fix it.
	 * @param string $evidence What was seen (optional).
	 */
	private function add( $id, $severity, $title, $why, $fix, $evidence = '' ) {
		$this->findings[] = compact( 'id', 'severity', 'title', 'why', 'fix', 'evidence' );
	}

	/**
	 * A GET request to this site itself. No redirects followed; small answers.
	 *
	 * @param string $url       URL on this site.
	 * @param bool   $sslverify Verify the certificate.
	 * @return array|WP_Error
	 */
	private function fetch( $url, $sslverify = true ) {
		return wp_remote_get(
			$url,
			array(
				'timeout'             => 10,
				'redirection'         => 0,
				'sslverify'           => $sslverify,
				'limit_response_size' => 65536,
				'user-agent'          => 'LuvoSiteCheck/' . LUVO_SITE_CHECK_VERSION . '; ' . home_url( '/' ),
			)
		);
	}

	/** HTTPS in the site address. */
	private function check_https( $home, $page ) {
		if ( 'https' !== wp_parse_url( $home, PHP_URL_SCHEME ) ) {
			$this->add(
				'no-https',
				'high',
				__( 'Your site address does not use HTTPS', 'luvo-site-check' ),
				__( 'Everything visitors type in, including passwords, travels across the internet readable by others.', 'luvo-site-check' ),
				__( 'Ask your host for a free certificate (Let\'s Encrypt) and change the site address in Settings > General to https://.', 'luvo-site-check' )
			);
			return;
		}
		if ( is_wp_error( $page ) && preg_match( '/certificate|SSL/i', $page->get_error_message() ) ) {
			$this->add(
				'cert',
				'high',
				__( 'The HTTPS certificate is not valid', 'luvo-site-check' ),
				__( 'Browsers show a warning and visitors are not protected against eavesdropping.', 'luvo-site-check' ),
				__( 'Renew the certificate or turn on automatic renewal at your host.', 'luvo-site-check' ),
				$page->get_error_message()
			);
			return;
		}
		$this->passed[] = __( 'The site uses HTTPS', 'luvo-site-check' );
	}

	/** Certificate expiry, read from a TLS handshake with this site. */
	private function check_certificate( $home ) {
		$host = wp_parse_url( $home, PHP_URL_HOST );
		if ( 'https' !== wp_parse_url( $home, PHP_URL_SCHEME ) || ! $host || ! function_exists( 'openssl_x509_parse' ) || ! function_exists( 'stream_socket_client' ) ) {
			return;
		}
		$context = stream_context_create(
			array(
				'ssl' => array(
					'capture_peer_cert' => true,
					'verify_peer'       => false,
					'verify_peer_name'  => false,
					'SNI_enabled'       => true,
					'peer_name'         => $host,
				),
			)
		);
		$errno  = 0;
		$errstr = '';
		$socket = @stream_socket_client( 'ssl://' . $host . ':443', $errno, $errstr, 8, STREAM_CLIENT_CONNECT, $context ); // phpcs:ignore WordPress.PHP.NoSilencedErrors.Discouraged -- a failed handshake is reported elsewhere.
		if ( ! $socket ) {
			return;
		}
		$params = stream_context_get_params( $socket );
		fclose( $socket ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose
		if ( empty( $params['options']['ssl']['peer_certificate'] ) ) {
			return;
		}
		$cert = openssl_x509_parse( $params['options']['ssl']['peer_certificate'] );
		if ( empty( $cert['validTo_time_t'] ) ) {
			return;
		}
		$days = (int) floor( ( $cert['validTo_time_t'] - time() ) / DAY_IN_SECONDS );
		$date = wp_date( get_option( 'date_format' ), $cert['validTo_time_t'] );
		if ( $days < 0 ) {
			return; // Reported as not valid.
		}
		if ( $days < 14 ) {
			/* translators: %d: number of days */
			$this->add( 'cert-expiry', 'high', sprintf( __( 'The certificate expires in %d day(s)', 'luvo-site-check' ), $days ), __( 'After that, visitors see a warning and may not reach your site.', 'luvo-site-check' ), __( 'Renew it now and check that automatic renewal works.', 'luvo-site-check' ), $date );
		} elseif ( $days < 30 ) {
			/* translators: %d: number of days */
			$this->add( 'cert-expiry', 'medium', sprintf( __( 'The certificate expires in %d days', 'luvo-site-check' ), $days ), __( 'Automatic renewal does not seem to work.', 'luvo-site-check' ), __( 'Check the automatic renewal at your host.', 'luvo-site-check' ), $date );
		} else {
			/* translators: %s: date */
			$this->passed[] = sprintf( __( 'Certificate valid until %s', 'luvo-site-check' ), $date );
		}
	}

	/** http:// sends visitors on to https://. */
	private function check_redirect( $home ) {
		if ( 'https' !== wp_parse_url( $home, PHP_URL_SCHEME ) ) {
			return;
		}
		$r = $this->fetch( set_url_scheme( $home, 'http' ) );
		if ( is_wp_error( $r ) ) {
			$this->passed[] = __( 'Port 80 is closed (HTTPS only)', 'luvo-site-check' );
			return;
		}
		$code     = (int) wp_remote_retrieve_response_code( $r );
		$location = (string) wp_remote_retrieve_header( $r, 'location' );
		if ( $code >= 300 && $code < 400 && 0 === strpos( $location, 'https://' ) ) {
			$this->passed[] = __( 'http:// sends visitors on to https://', 'luvo-site-check' );
		} else {
			$this->add( 'redirect', 'medium', __( 'http:// does not send visitors on to https://', 'luvo-site-check' ), __( 'Someone who types your address without https gets an unprotected connection.', 'luvo-site-check' ), __( 'Redirect all http requests with a 301 to https:// (your host can turn this on).', 'luvo-site-check' ), 'HTTP ' . $code );
		}
	}

	/**
	 * Security headers and versions on show.
	 *
	 * @param array $page  Response for the home page.
	 * @param bool  $https Whether the site runs on HTTPS.
	 */
	private function check_headers( $page, $https ) {
		$h       = static function ( $name ) use ( $page ) {
			$v = wp_remote_retrieve_header( $page, $name );
			return is_array( $v ) ? implode( ', ', $v ) : (string) $v;
		};
		$hsts    = $h( 'strict-transport-security' );
		$csp     = $h( 'content-security-policy' );
		$max_age = preg_match( '/max-age\s*=\s*"?(\d+)/i', $hsts, $m ) ? (int) $m[1] : 0;

		if ( ! $https ) {
			// HSTS only means something once the site runs on HTTPS.
		} elseif ( '' === $hsts ) {
			$this->add( 'hsts', 'medium', __( 'Browsers are not told to always use HTTPS (no HSTS)', 'luvo-site-check' ), __( 'Without HSTS, someone on the same wifi can steer a visitor to an unprotected version of your site.', 'luvo-site-check' ), __( 'Send the header Strict-Transport-Security: max-age=31536000; includeSubDomains (in .htaccess, your host panel or a security plugin).', 'luvo-site-check' ) );
		} elseif ( $max_age < 15552000 ) {
			$this->add( 'hsts-short', 'low', __( 'HSTS is on, but short', 'luvo-site-check' ), __( 'A max-age of at least half a year is recommended.', 'luvo-site-check' ), __( 'Set max-age=31536000.', 'luvo-site-check' ), $hsts );
		} else {
			$this->passed[] = __( 'HTTPS is enforced (HSTS)', 'luvo-site-check' );
		}
		if ( '' === $h( 'x-frame-options' ) && false === stripos( $csp, 'frame-ancestors' ) ) {
			$this->add( 'framing', 'medium', __( 'Other sites can show your site inside a frame', 'luvo-site-check' ), __( 'An attacker can then make visitors click your buttons without noticing (clickjacking), for example on your login page.', 'luvo-site-check' ), __( 'Send X-Frame-Options: SAMEORIGIN, or Content-Security-Policy: frame-ancestors \'self\'.', 'luvo-site-check' ) );
		} else {
			$this->passed[] = __( 'Protected against clickjacking', 'luvo-site-check' );
		}
		if ( '' === $csp ) {
			$this->add( 'csp', 'low', __( 'No Content-Security-Policy', 'luvo-site-check' ), __( 'A CSP limits the damage if someone manages to inject a script into your pages.', 'luvo-site-check' ), __( 'Start with a policy in report-only mode and tighten it step by step; test with your theme and plugins.', 'luvo-site-check' ) );
		} else {
			$this->passed[] = __( 'Content-Security-Policy present', 'luvo-site-check' );
		}
		if ( false === stripos( $h( 'x-content-type-options' ), 'nosniff' ) ) {
			$this->add( 'nosniff', 'low', __( 'X-Content-Type-Options is missing', 'luvo-site-check' ), __( 'Browsers may run files differently than intended.', 'luvo-site-check' ), __( 'Send X-Content-Type-Options: nosniff', 'luvo-site-check' ) );
		} else {
			$this->passed[] = 'X-Content-Type-Options: nosniff';
		}
		if ( '' === $h( 'referrer-policy' ) ) {
			$this->add( 'referrer', 'low', __( 'Referrer-Policy is missing', 'luvo-site-check' ), __( 'Full addresses of your pages can leak to other sites.', 'luvo-site-check' ), __( 'Send Referrer-Policy: strict-origin-when-cross-origin', 'luvo-site-check' ) );
		} else {
			$this->passed[] = __( 'Referrer-Policy set', 'luvo-site-check' );
		}
		$server  = $h( 'server' );
		$powered = $h( 'x-powered-by' );
		if ( preg_match( '/\d/', $server ) || '' !== $powered ) {
			$this->add( 'version-shown', 'low', __( 'Your server tells everyone which software and version it runs', 'luvo-site-check' ), __( 'That helps an attacker look for known weaknesses in exactly that version.', 'luvo-site-check' ), __( 'Hide the Server version and X-Powered-By (expose_php = Off; ask your host).', 'luvo-site-check' ), trim( $server . ' ' . $powered ) );
		} else {
			$this->passed[] = __( 'No software versions in the headers', 'luvo-site-check' );
		}
	}

	/** Files that must never be in the web root. Checked on disk, then whether the web can reach them. */
	private function check_exposed_files() {
		$candidates = array(
			'.env'                => array( 'high', __( 'An .env file with passwords and keys is in your site folder', 'luvo-site-check' ) ),
			'.git/HEAD'           => array( 'high', __( 'A Git folder is in your site folder: your whole source code may be downloadable', 'luvo-site-check' ) ),
			'wp-config.php.bak'   => array( 'high', __( 'A backup of wp-config.php (with your database password) is in your site folder', 'luvo-site-check' ) ),
			'wp-config.php~'      => array( 'high', __( 'A backup of wp-config.php (with your database password) is in your site folder', 'luvo-site-check' ) ),
			'wp-config.php.save'  => array( 'high', __( 'A backup of wp-config.php (with your database password) is in your site folder', 'luvo-site-check' ) ),
			'wp-config.php.old'   => array( 'high', __( 'A backup of wp-config.php (with your database password) is in your site folder', 'luvo-site-check' ) ),
			'.htpasswd'           => array( 'high', __( 'A password file (.htpasswd) is in your site folder', 'luvo-site-check' ) ),
			'phpinfo.php'         => array( 'medium', __( 'A phpinfo page shows all your server settings', 'luvo-site-check' ) ),
			'info.php'            => array( 'medium', __( 'A phpinfo page shows all your server settings', 'luvo-site-check' ) ),
			'.DS_Store'           => array( 'low', __( 'A .DS_Store file reveals which files are on the server', 'luvo-site-check' ) ),
		);
		$root   = trailingslashit( ABSPATH );
		$found  = 0;
		foreach ( $candidates as $file => $meta ) {
			if ( file_exists( $root . $file ) ) {
				++$found;
				$this->report_file( $file, $root . $file, home_url( '/' . $file ), $meta[0], $meta[1] );
			}
		}
		$log = trailingslashit( WP_CONTENT_DIR ) . 'debug.log';
		if ( file_exists( $log ) ) {
			++$found;
			$this->report_file( 'wp-content/debug.log', $log, content_url( '/debug.log' ), 'medium', __( 'The WordPress error log is in a public folder', 'luvo-site-check' ) );
		}
		foreach ( array_merge( (array) glob( $root . '*.sql' ), (array) glob( $root . '*.zip' ), (array) glob( $root . '*.tar.gz' ) ) as $path ) {
			if ( ! $path ) {
				continue;
			}
			++$found;
			$name = basename( $path );
			$this->report_file( $name, $path, home_url( '/' . rawurlencode( $name ) ), 'high', __( 'A backup or database dump is in your site folder', 'luvo-site-check' ) );
		}
		if ( 0 === $found ) {
			$this->passed[] = __( 'No known sensitive files in your site folder', 'luvo-site-check' );
		}
	}

	/** Report a sensitive file: worse when the web can fetch it. */
	private function report_file( $label, $path, $url, $severity, $title ) {
		$r         = $this->fetch( $url, false );
		$reachable = ! is_wp_error( $r ) && 200 === (int) wp_remote_retrieve_response_code( $r );
		if ( $reachable ) {
			$why = __( 'Anyone who tries this address gets the file. Attackers try these addresses automatically.', 'luvo-site-check' );
		} else {
			$severity = 'high' === $severity ? 'medium' : 'low';
			$why      = __( 'The web server blocks it for now, but one configuration change can make it public.', 'luvo-site-check' );
		}
		/* translators: %s: file name */
		$fix = sprintf( __( 'Remove %s from the site folder, and change any password or key that was in it.', 'luvo-site-check' ), $label );
		$this->add( 'file:' . $label, $severity, $title, $why, $fix, $reachable ? $url : $path );
	}

	/** The uploads folder must not list its files. */
	private function check_directory_listing() {
		$uploads = wp_get_upload_dir();
		if ( empty( $uploads['baseurl'] ) ) {
			return;
		}
		$r = $this->fetch( trailingslashit( $uploads['baseurl'] ), false );
		if ( ! is_wp_error( $r ) && 200 === (int) wp_remote_retrieve_response_code( $r ) && preg_match( '/<title>\s*Index of \//i', wp_remote_retrieve_body( $r ) ) ) {
			$this->add( 'listing', 'medium', __( 'Your uploads folder shows a list of all files', 'luvo-site-check' ), __( 'Anyone can browse every file you ever uploaded, also ones that are not linked anywhere.', 'luvo-site-check' ), __( 'Turn off directory listing (Options -Indexes in .htaccess), or ask your host.', 'luvo-site-check' ) );
		} else {
			$this->passed[] = __( 'Folders do not list their files', 'luvo-site-check' );
		}
	}

	/** WordPress, plugins, themes and PHP up to date, from what WordPress already knows. */
	private function check_software() {
		global $wp_version;
		$core = get_site_transient( 'update_core' );
		$new  = '';
		if ( is_object( $core ) && ! empty( $core->updates ) ) {
			foreach ( $core->updates as $u ) {
				if ( isset( $u->response, $u->current ) && 'upgrade' === $u->response && version_compare( $u->current, $wp_version, '>' ) ) {
					$new = $u->current;
					break;
				}
			}
		}
		if ( $new ) {
			/* translators: 1: installed version, 2: available version */
			$this->add( 'core-update', 'high', sprintf( __( 'WordPress %1$s is out of date (%2$s is available)', 'luvo-site-check' ), $wp_version, $new ), __( 'Updates fix known security holes; attackers look for sites that skip them.', 'luvo-site-check' ), __( 'Make a backup and update via Dashboard > Updates.', 'luvo-site-check' ) );
		} else {
			/* translators: %s: version */
			$this->passed[] = sprintf( __( 'WordPress %s is up to date (as far as WordPress last checked)', 'luvo-site-check' ), $wp_version );
		}
		foreach ( array(
			/* translators: %d: number of plugins */
			'update_plugins' => __( '%d plugin(s) have an update waiting', 'luvo-site-check' ),
			/* translators: %d: number of themes */
			'update_themes'  => __( '%d theme(s) have an update waiting', 'luvo-site-check' ),
		) as $key => $label ) {
			$t     = get_site_transient( $key );
			$count = ( is_object( $t ) && ! empty( $t->response ) ) ? count( (array) $t->response ) : 0;
			if ( $count > 0 ) {
				$this->add( $key, 'medium', sprintf( $label, $count ), __( 'Most hacked WordPress sites run an outdated plugin or theme.', 'luvo-site-check' ), __( 'Update them via Dashboard > Updates, and remove what you do not use.', 'luvo-site-check' ) );
			}
		}
		$php = PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION;
		if ( isset( self::PHP_END_OF_SUPPORT[ $php ] ) ) {
			$days = (int) floor( ( strtotime( self::PHP_END_OF_SUPPORT[ $php ] ) - time() ) / DAY_IN_SECONDS );
			if ( $days < 0 ) {
				/* translators: %s: PHP version */
				$this->add( 'php-eol', 'high', sprintf( __( 'PHP %s no longer gets security updates', 'luvo-site-check' ), $php ), __( 'New holes in this version stay open.', 'luvo-site-check' ), __( 'Ask your host to move your site to a supported PHP version (test first).', 'luvo-site-check' ) );
			} elseif ( $days < 90 ) {
				/* translators: 1: PHP version, 2: number of days */
				$this->add( 'php-eol', 'medium', sprintf( __( 'PHP %1$s stops getting security updates in %2$d days', 'luvo-site-check' ), $php, $days ), __( 'After that date, new holes in this version stay open.', 'luvo-site-check' ), __( 'Plan the move to a newer PHP version with your host now.', 'luvo-site-check' ) );
			} else {
				/* translators: %s: PHP version */
				$this->passed[] = sprintf( __( 'PHP %s still gets security updates', 'luvo-site-check' ), $php );
			}
		} elseif ( version_compare( $php, '7.4', '<' ) ) {
			/* translators: %s: PHP version */
			$this->add( 'php-eol', 'high', sprintf( __( 'PHP %s no longer gets security updates', 'luvo-site-check' ), $php ), __( 'New holes in this version stay open.', 'luvo-site-check' ), __( 'Ask your host to move your site to a supported PHP version (test first).', 'luvo-site-check' ) );
		}
	}

	/** Risky settings in WordPress itself. */
	private function check_settings() {
		if ( defined( 'WP_DEBUG' ) && WP_DEBUG && ( ! defined( 'WP_DEBUG_DISPLAY' ) || WP_DEBUG_DISPLAY ) ) {
			$this->add( 'debug-display', 'medium', __( 'Error messages are shown to visitors', 'luvo-site-check' ), __( 'Error messages reveal file paths and details that help an attacker.', 'luvo-site-check' ), __( 'Set WP_DEBUG_DISPLAY to false in wp-config.php (or turn WP_DEBUG off on the live site).', 'luvo-site-check' ) );
		}
		if ( username_exists( 'admin' ) ) {
			$this->add( 'admin-user', 'medium', __( 'There is a user named "admin"', 'luvo-site-check' ), __( 'It is the first name attackers try when they guess passwords.', 'luvo-site-check' ), __( 'Create a new administrator with another name, move the content to it and delete "admin".', 'luvo-site-check' ) );
		} else {
			$this->passed[] = __( 'No user named "admin"', 'luvo-site-check' );
		}
		if ( ! defined( 'DISALLOW_FILE_EDIT' ) || ! DISALLOW_FILE_EDIT ) {
			$this->add( 'file-edit', 'low', __( 'Theme and plugin files can be edited from the dashboard', 'luvo-site-check' ), __( 'Whoever gets into an admin account can then change code on your server directly.', 'luvo-site-check' ), __( 'Add define( \'DISALLOW_FILE_EDIT\', true ); to wp-config.php.', 'luvo-site-check' ) );
		}
		if ( apply_filters( 'xmlrpc_enabled', true ) ) { // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- core hook, read only.
			$this->add( 'xmlrpc', 'low', __( 'XML-RPC is on', 'luvo-site-check' ), __( 'It is often used to guess passwords many times per request. Most sites do not need it.', 'luvo-site-check' ), __( 'Turn it off, unless the WordPress app or Jetpack needs it (a security plugin or your host can do this).', 'luvo-site-check' ) );
		}
	}
}
