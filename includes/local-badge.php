<?php
/**
 * Repère visuel sur les sites locaux, pour ne pas les confondre avec les sites en ligne.
 * Barre d'admin orange + badge « LOCAL », onglet préfixé « [LOCAL] », bande « LOCAL » en coin sur le front.
 * Ne fait rien si l'environnement n'est pas « local » (WP_ENVIRONMENT_TYPE, défini par Local dans wp-config.php) :
 * inerte sur les sites en ligne.
 */

if (!defined('ABSPATH')) {
    exit;
}

if (wp_get_environment_type() !== 'local') {
    return;
}

// Badge dans la barre d'admin.
add_action('admin_bar_menu', function ($bar) {
    $bar->add_node([
        'id'     => 'obwp-local',
        'title'  => 'LOCAL',
        'parent' => 'top-secondary',
    ]);
}, 0);

// Barre d'admin orange (admin et front).
$obwp_local_bar_css = function () {
    if (!is_admin_bar_showing()) {
        return;
    }
    echo '<style>
        #wpadminbar { background: #e65100 !important; }
        #wpadminbar #wp-admin-bar-obwp-local > .ab-item { background: #fff !important; color: #e65100 !important; font-weight: 700; letter-spacing: .08em; }
    </style>';
};
add_action('admin_head', $obwp_local_bar_css);
add_action('wp_head', $obwp_local_bar_css);

// Titre de l'onglet en admin.
add_filter('admin_title', fn($title) => '[LOCAL] ' . $title);

// Titre de l'onglet et bande en coin sur le front.
add_action('wp_footer', function () {
    echo '<div style="position:fixed;bottom:0;left:0;z-index:999999;padding:4px 12px;background:#e65100;color:#fff;font:700 12px/1.4 sans-serif;letter-spacing:.08em;pointer-events:none;">LOCAL</div>';
    echo '<script>if (document.title.indexOf("[LOCAL]") !== 0) { document.title = "[LOCAL] " + document.title; }</script>';
});
