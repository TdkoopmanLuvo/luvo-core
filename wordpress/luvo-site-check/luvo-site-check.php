<?php
/**
 * Plugin Name:       Luvo Site Check
 * Plugin URI:        https://play.getluvo.nl/luvo-core
 * Description:       Checks your own site for common security mistakes (HTTPS, security headers, exposed files, outdated software, risky settings) and for instructions hidden for AI tools in your posts. Runs on your own server; nothing is sent anywhere.
 * Version:           1.0.0
 * Requires at least: 6.5
 * Requires PHP:      7.4
 * Author:            Luvo
 * Author URI:        https://getluvo.nl
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       luvo-site-check
 * Domain Path:       /languages
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'LUVO_SITE_CHECK_VERSION', '1.0.0' );
define( 'LUVO_SITE_CHECK_DIR', plugin_dir_path( __FILE__ ) );

require_once LUVO_SITE_CHECK_DIR . 'includes/class-luvo-site-check-checks.php';
require_once LUVO_SITE_CHECK_DIR . 'includes/class-luvo-site-check-hidden-text.php';
require_once LUVO_SITE_CHECK_DIR . 'includes/class-luvo-site-check-admin.php';

add_action(
	'init',
	static function () {
		load_plugin_textdomain( 'luvo-site-check', false, dirname( plugin_basename( __FILE__ ) ) . '/languages' );
	}
);

if ( is_admin() ) {
	Luvo_Site_Check_Admin::init();
}
