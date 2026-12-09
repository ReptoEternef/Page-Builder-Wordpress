<?php

// 0. Fonctions utilitaires / helpers
// 1. Timber & Setup theme
// 2. Theme options & option page
// 3. Enqueue scripts/styles
// 4. Hooks & filters
// 5. Metabox Wordpress
// 6. Updates Wordpress


//=============================================================================================================================================================
//                                                          0. Fonctions utilitaires / helpers
//=============================================================================================================================================================

// Onglet Style des blocs : écarts déclarés dans config.json, nettoyage de values.style, CSS généré
// (chargé avant la bibliothèque de blocs, qui lit les "gaps")
require_once get_template_directory() . '/includes/block-style.php';
// Couleurs du thème (Options du thème > Couleurs) : :root du CSS enfant + ajustements, filtre obwp_theme_colors
require_once get_template_directory() . '/includes/theme-colors.php';
// Paliers d'écran des réglages responsive (Options du thème > Breakpoints), lus par block-style.php
require_once get_template_directory() . '/includes/breakpoints.php';
// Modèles de blocs (Ajouter un bloc > Mes modèles) : stockage et actions AJAX
require_once get_template_directory() . '/includes/block-templates.php';

// Get a list of all blocks and make class instances so they can be used in page editor
function obwp_get_library() {
    $blocks_library = [];
    
    // first of, load from child theme if block exists there
    if (is_child_theme()) {
        $child_blocks_dir = get_stylesheet_directory() . '/templates/blocks';
        if (is_dir($child_blocks_dir)) {
            $blocks_library = obwp_scan_blocks_directory($child_blocks_dir, $blocks_library, 'child');
        }
    }
    
    // if not already loaded from child theme, then load parent's blocks
    $parent_blocks_dir = get_template_directory() . '/templates/blocks';
    if (is_dir($parent_blocks_dir)) {
        $blocks_library = obwp_scan_blocks_directory($parent_blocks_dir, $blocks_library, 'parent');
    }
        
    return $blocks_library;
}

// Helper function to scan a blocks directory and populate the library
function obwp_scan_blocks_directory($blocks_dir, $blocks_library = [], $source = 'parent') {
    foreach (glob($blocks_dir . '/*', GLOB_ONLYDIR) as $block_folder) {
        $block_name = basename($block_folder);

        // Bloc déjà fourni par l'enfant (scanné avant le parent) : on garde sa surcharge
        if (isset($blocks_library[$block_name])) {
            continue;
        }

        // Fichier <Type>.php, classe OBWP_<Type> (préfixe pour éviter les collisions avec les plugins)
        $file_name  = ucfirst($block_name);
        $class_name = 'OBWP_' . $file_name;
        $class_path = $block_folder . '/' . $file_name . '.php';

        if (file_exists($class_path)) {
            require_once $class_path;
            // false : ne pas déclencher les autoloaders des plugins
            if (class_exists($class_name, false)) {
                $block = new $class_name();
                obwp_set_block_picker_info($block, $block_folder, $block_name);
                $blocks_library[$block_name] = $block;
            }
        }
    }
    
    return $blocks_library;
}

/**
 * Infos du sélecteur de blocs, lues dans le config.json du dossier du bloc : "category", "description", "icon".
 * Bloc surchargé par un enfant dont le config.json ne les donne pas : on reprend celles du parent.
 */
function obwp_set_block_picker_info($block, $block_folder, $block_name) {
    if (!($block instanceof OBWP_Block)) return;

    $keys = ['category', 'description', 'icon'];
    $configs = [$block_folder . '/config.json', get_template_directory() . '/templates/blocks/' . $block_name . '/config.json'];

    foreach ($configs as $config_path) {
        if (!file_exists($config_path)) continue;
        $config = json_decode(file_get_contents($config_path), true);
        if (!is_array($config)) continue;
        foreach ($keys as $key) {
            if ($block->$key === '' && !empty($config[$key]) && is_string($config[$key])) {
                $block->$key = $config[$key];
            }
        }
        if (!$block->layout_icons && !empty($config['layout_icons']) && is_array($config['layout_icons'])) {
            $block->layout_icons = array_filter($config['layout_icons'], 'is_string');
        }
        // Écarts de l'onglet Style (includes/block-style.php)
        if (!$block->gaps && !empty($config['gaps']) && is_array($config['gaps'])) {
            $block->gaps = obwp_normalize_gaps($config['gaps']);
        }
    }

    // "technique" : le premier config.json qui le précise décide (un enfant peut mettre false)
    foreach ($configs as $config_path) {
        if (!file_exists($config_path)) continue;
        $config = json_decode(file_get_contents($config_path), true);
        if (is_array($config) && array_key_exists('technique', $config)) {
            $block->technique = (bool) $config['technique'];
            break;
        }
    }
}

// Types des blocs techniques (Ancre, Espace, Shortcode…), cachés sans le droit obwp_technical_blocks
function obwp_get_technical_block_types(): array {
    $types = [];
    foreach (obwp_get_library() as $type => $block) {
        if (!empty($block->technique)) $types[] = (string) $type;
    }
    return $types;
}

// Dropdown to select a block to add
function obwp_dropdown_block_selector($blocks_library) {
    ?>
    <div>
        <label for="block-selector">Liste des blocs</label>
        <select name="blocks" id="block-type-selector">
            <?php
            foreach ($blocks_library as $block) {
                ?>
                <option value="<?= esc_attr($block->type) ?>"><?= esc_html($block->display_name) ?></option>
                <?php
            }
            ?>
        </select>
    </div>
    <?php
}
function obwp_dropdown_lang_selector($lang_array) {
    ?>
    <!-- <label for="block-selector">Liste des blocs :</label> -->
    <select name="langs" id="lang-selector">
        <?php
        foreach ($lang_array as $lang) {
            ?>
            <option value="<?= esc_attr($lang) ?>"><?= esc_html($lang) ?></option>
            <?php
        }
        ?>
    </select>
    <?php
}


// Version du format de _page_blocks. Elle est enregistrée à part, dans la postmeta _page_blocks_version,
// pour que le JSON garde sa forme (un ancien thème ou du code externe le lit toujours).
// Pour changer le format : incrémenter, puis ajouter dans obwp_get_blocks_migrations() la migration
// N => fonction qui convertit les blocs du format N-1 vers le format N.
define('OBWP_BLOCKS_FORMAT', 1);

function obwp_get_blocks_migrations(): array {
    return [
        // 2 => function (array $blocks): array { ...; return $blocks; },
    ];
}

// Convertit des blocs enregistrés au format $from vers le format actuel, migration par migration
function obwp_migrate_blocks(array $blocks, int $from): array {
    $migrations = obwp_get_blocks_migrations();
    for ($version = $from + 1; $version <= OBWP_BLOCKS_FORMAT; $version++) {
        if (isset($migrations[$version])) {
            $blocks = $migrations[$version]($blocks);
        }
    }
    return $blocks;
}

// Simple function to get the JSON of saved blocks in page from the meta key _page_blocks
function obwp_get_blocks_in_page(int $post_id): array {
    $json_meta = get_post_meta($post_id, '_page_blocks', true);

    $decoded = $json_meta ? json_decode($json_meta, true) : [];

    // JSON corrompu en base : tableau vide plutôt qu'une fatale (type de retour array)
    if (!is_array($decoded)) {
        return [];
    }

    // Pages enregistrées avant le versionnage : format 1
    $version = (int) get_post_meta($post_id, '_page_blocks_version', true) ?: 1;
    if ($version > OBWP_BLOCKS_FORMAT) {
        error_log('OBWP : _page_blocks du post ' . $post_id . ' au format ' . $version . ', plus récent que ce thème (' . OBWP_BLOCKS_FORMAT . ').');
    }

    return obwp_migrate_blocks($decoded, $version);
}

// Displays an error if metabox's callback is missing
function meta_box_error() {
    echo "Error with callback function. Page builder's path missing. File : admin-page-builder.php";
}

function createInput($data, $inputType, $name, $placeholder) {
    $lang = obwp_get_current_lang();

    switch ($inputType) {
        case 'text':
            ?> <input type="text" name="<?= $name ?>" placeholder="<?= $placeholder ?>" value="<?= $data[$name][$lang] ?? '' ?>"> <?php
            break;
        
        case 'textarea':
            ?> <textarea type="text" name="<?= $name ?>" placeholder="<?= $placeholder ?>"><?= $data[$name][$lang] ?? '' ?></textarea> <?php
            break;
        
        default:
            # code...
            break;
    }
}

function obwp_dropdown($object, $option) {
    // $object is $this
    // $option can be either 'layout' or 'color_context'

    ?>
    <div>
        <label for="<?php echo $option ?>"><?php echo $option ?></label>
        <select name="<?php echo $option ?>" id="">
            <?php
            if ($option === 'layout' && $object->layouts) {
                foreach ($object->layouts as $layout) {
                    ?> <option value="<?= esc_attr($layout) ?>" id=""><?= esc_attr($layout) ?></option> <?php
                }
            }
            else if ($option === 'color_context') {
                ?> <option value="default" id="">default colors</option> <?php
                ?> <option value="color-inverted" id="">inverted colors</option> <?php
            }
            ?>
        </select>
    </div>
    <?php
}

/** 
 * Easily include top and bottom template option parts of blocks, default or custom. Avoids having a different one for each blocks.
 * Enter file's name as a string, with or without php extension.
 * function_exists : un thème enfant peut déclarer sa propre version (functions.php enfant chargé avant le parent).
 * Pas de souci de hoisting : la fonction n'est appelée qu'au rendu des admin.php, bien après le chargement des functions.php.
 */
if (!function_exists('include_block_options')) {
function include_block_options(string $file_name, bool $is_on_top, bool $in_parent_theme, object $block) {
    // check if it's in parent or child theme
    $base_path = '';
    if ($in_parent_theme) {
        $base_path = get_template_directory() . DIRECTORY_SEPARATOR . 'templates' . DIRECTORY_SEPARATOR . 'partials' . DIRECTORY_SEPARATOR . 'block_options';

    } else {
        $base_path = get_stylesheet_directory() . DIRECTORY_SEPARATOR . 'templates' . DIRECTORY_SEPARATOR . 'partials' . DIRECTORY_SEPARATOR . 'block_options';
    }

    // check file extension, send a warning if it's wrong
    $file_ext = pathinfo($file_name, PATHINFO_EXTENSION);
    if (!$file_ext) {
        $file_name = $file_name . '.php';
    }

    // construct complete path
    $file_path = $base_path . DIRECTORY_SEPARATOR . $file_name;

    if (file_exists($file_path)) {
        include($file_path);
    }
    elseif (!file_exists($file_path) && $in_parent_theme === false) {
        include_block_options($file_name, $is_on_top, true, $block);
    }
    else {
        echo 'WARNING : File or directory does not exists > ' . $file_path;
    }
}
}

function obwp_get_available_langs() {
    $options = get_option('obwp_options', []);
    $langs = $options['available_langs'] ?? [];

    if (!is_array($langs)) {
        return [];
    }

    return array_values(array_map('sanitize_key', $langs));
}

function obwp_get_default_lang() {
    $langs = obwp_get_available_langs();
    return $langs[0] ?? 'fr';
}

function obwp_get_current_lang() {
    $available = obwp_get_available_langs();
    $default = obwp_get_default_lang();

    if (empty($available)) {
        return $default;
    }

    $lang = $_SESSION['lang'] ?? $default;
    $lang = sanitize_key($lang);

    return in_array($lang, $available, true) ? $lang : $default;
}

// Résoudre les IDs d'attachments depuis leurs URLs
add_action('wp_ajax_obwp_get_attachment_ids', function() {
    $urls = $_POST['urls'] ?? [];
    $ids = [];
    foreach ($urls as $url) {
        $id = attachment_url_to_postid($url);
        if ($id) $ids[] = $id;
    }
    wp_send_json_success($ids);
});

//=============================================================================================================================================================
//                                                          1. Timber & Setup theme
//=============================================================================================================================================================

if ( file_exists( __DIR__ . '/vendor/autoload.php' ) ) {
    require_once __DIR__ . '/vendor/autoload.php';
} else {
    add_action('admin_notices', function(){
        echo '<div class="notice notice-error"><p>Timber n\'est pas installé — exécute <code>composer require timber/timber</code> dans le dossier du thème.</p></div>';
    });
    return;
}

\Timber\Timber::$dirname = ['templates'];

add_action('after_setup_theme', function() {
    add_theme_support('post-thumbnails');
    add_theme_support('title-tag');
    add_theme_support('custom-logo', [
        'height'      => 100,
        'width'       => 400,
        'flex-height' => true,
        'flex-width'  => true,
    ]);

    register_nav_menus([
        'primary' => 'Menu Principal',
    ]);
});

add_action('init', function() {
    if (!session_id()) session_start();
    if (isset($_GET['lang'])) {
        $_SESSION['lang'] = sanitize_text_field($_GET['lang']);
    }
});

// Context Timber & options thème
add_filter('timber/context', function($context) {
    $custom_logo_id = get_theme_mod('custom_logo');
    $context['site_url'] = get_site_url();
    $context['logo_url'] = wp_get_attachment_image_url($custom_logo_id, 'full');
    $context['options'] = get_option('obwp_options', []);
    $context['lang'] = obwp_get_current_lang();
    $lang = obwp_get_current_lang();
    $context['menu'] = \Timber\Timber::get_menu('primary_' . $lang);
    $context['pages'] = \Timber\Timber::get_posts([
        'post_type' => 'page',
        'posts_per_page' => -1,
    ]);
    return $context;
});

$page_builder_path = get_template_directory() . '/includes/admin-page-builder.php';
if (file_exists($page_builder_path)) {
    require_once $page_builder_path;
}



//=============================================================================================================================================================
//                                                          2. Theme options & option page
//=============================================================================================================================================================

// Get rid of Gutemberg
add_action('admin_init', function() {
    remove_post_type_support('page', 'editor');
    remove_post_type_support('page', 'comments');
});

// 1. Ajouter la page d'options
add_action('admin_menu', function() {
    add_menu_page(
        'Options du thème',        // Titre de la page
        'Options du thème',        // Titre du menu
        'manage_options',          // Capacité
        'obwp-theme-options',      // Slug
        'render_theme_options',    // Callback
        'dashicons-admin-generic', // Icône
        3                          // Position (juste sous Tableau de bord)
    );
});

function render_theme_options() {
    include get_template_directory() . DIRECTORY_SEPARATOR . 'includes' . DIRECTORY_SEPARATOR . 'admin-obwp-screen.php';
}

/**
 * Onglets de l'écran OBWP. Un module ou un thème enfant ajoute le sien avec :
 * add_filter('obwp_admin_tabs', function($tabs) {
 *     $tabs['agenda'] = ['label' => 'Agenda', 'icon' => 'calendar-alt', 'capability' => 'manage_options', 'file' => __DIR__ . '/admin/agenda.php'];
 *     return $tabs; // 'callback' => 'ma_fonction' est accepté à la place de 'file' ; 'icon' = dashicon sans « dashicons- » (facultatif)
 * });
 */
function obwp_get_admin_tabs() {
    $tabs = [
        'general' => [
            'icon'       => 'admin-generic',
            'label'      => 'Général',
            'capability' => 'manage_options',
            'file'       => get_template_directory() . DIRECTORY_SEPARATOR . 'includes' . DIRECTORY_SEPARATOR . 'admin-option-page.php',
        ],
        'updates' => [
            'icon'       => 'update',
            'label'      => 'Mises à jour',
            'capability' => 'manage_options',
            'file'       => get_template_directory() . DIRECTORY_SEPARATOR . 'includes' . DIRECTORY_SEPARATOR . 'admin-tab-updates.php',
        ],
        'contact' => [
            'icon'       => 'email-alt',
            'label'      => 'Contact',
            'capability' => 'manage_options',
            'file'       => get_template_directory() . DIRECTORY_SEPARATOR . 'includes' . DIRECTORY_SEPARATOR . 'admin-tab-contact.php',
        ],
        'roles' => [
            'icon'       => 'groups',
            'label'      => 'Droits',
            'capability' => 'manage_options',
            'file'       => get_template_directory() . DIRECTORY_SEPARATOR . 'includes' . DIRECTORY_SEPARATOR . 'admin-tab-roles.php',
        ],
        'colors' => [
            'icon'       => 'art',
            'label'      => 'Couleurs',
            'capability' => 'manage_options',
            'file'       => get_template_directory() . DIRECTORY_SEPARATOR . 'includes' . DIRECTORY_SEPARATOR . 'admin-tab-colors.php',
        ],
        'breakpoints' => [
            'icon'       => 'smartphone',
            'label'      => 'Breakpoints',
            'capability' => 'manage_options',
            'file'       => get_template_directory() . DIRECTORY_SEPARATOR . 'includes' . DIRECTORY_SEPARATOR . 'admin-tab-breakpoints.php',
        ],
    ];

    $tabs = apply_filters('obwp_admin_tabs', $tabs);

    // Mises à jour toujours en dernier, même après les onglets ajoutés par le filtre
    if (isset($tabs['updates'])) {
        $updates = $tabs['updates'];
        unset($tabs['updates']);
        $tabs['updates'] = $updates;
    }

    return array_filter($tabs, function($tab) {
        return current_user_can($tab['capability'] ?? 'manage_options');
    });
}

add_action('admin_init', function() {
    register_setting('obwp_options_group', 'obwp_options');

    // Onglet Droits : rôles qui reçoivent chaque capacité du page builder
    register_setting('obwp_roles_group', 'obwp_roles', [
        'sanitize_callback' => function($input) {
            $valid_roles = array_keys(wp_roles()->get_names());
            $clean = [];
            foreach (array_keys(obwp_get_builder_caps()) as $cap) {
                $roles = (array) ($input[$cap] ?? []);
                $clean[$cap] = array_values(array_intersect(array_map('sanitize_key', $roles), $valid_roles));
            }
            return $clean;
        },
    ]);

    // Onglet Contact : adresses qui reçoivent les messages de contact
    register_setting('obwp_contact_group', 'obwp_contact', [
        'sanitize_callback' => function($input) {
            $raw = $input['recipients'] ?? '';
            if (is_array($raw)) {
                $raw = implode("\n", $raw); // un input par adresse
            }
            $lines = preg_split('/[\s,;]+/', (string) $raw, -1, PREG_SPLIT_NO_EMPTY);
            $valid = [];
            $invalid = [];
            foreach ($lines as $line) {
                $email = sanitize_email($line);
                if ($email && is_email($email)) {
                    $valid[] = $email;
                } else {
                    $invalid[] = $line;
                }
            }
            if ($invalid) {
                add_settings_error('obwp_contact', 'obwp_contact_invalid', 'Adresses ignorées car invalides : ' . esc_html(implode(', ', $invalid)));
            }

            $sender_email = sanitize_email($input['sender_email'] ?? '');
            if (!empty($input['sender_email']) && !is_email($sender_email)) {
                add_settings_error('obwp_contact', 'obwp_contact_sender_invalid', 'Adresse d\'expédition ignorée car invalide : ' . esc_html($input['sender_email']));
                $sender_email = '';
            }

            return [
                'recipients'         => array_values(array_unique($valid)),
                'sender_name'        => sanitize_text_field($input['sender_name'] ?? ''),
                'sender_email'       => $sender_email,
                'recaptcha_site_key' => sanitize_text_field($input['recaptcha_site_key'] ?? ''),
                'recaptcha_secret'   => sanitize_text_field($input['recaptcha_secret'] ?? ''),
            ];
        },
    ]);
});

/**
 * Adresses qui reçoivent les messages de contact (onglet Contact de l'écran OBWP).
 * Retourne l'e-mail d'administration du site si aucune adresse n'est renseignée.
 */
function obwp_get_contact_recipients() {
    $contact = get_option('obwp_contact', []);
    $recipients = $contact['recipients'] ?? [];

    if (empty($recipients) || !is_array($recipients)) {
        return [get_option('admin_email')];
    }

    return $recipients;
}

// Formulaire de contact : bloc contactForm, shortcode [contact_form], envoi, CPT des messages
require_once get_template_directory() . '/includes/contact-form.php';

add_filter('timber/twig', function ($twig) {
    $twig->enableDebug();
    return $twig;
});

register_nav_menus([
    'primary_fr' => 'Menu Principal FR',
    'primary_en' => 'Menu Principal EN',
    'primary_esp' => 'Menu Principal ESP',
]);



//=============================================================================================================================================================
//                                                          3. Enqueue scripts/styles
//=============================================================================================================================================================

// Enqueue CSS & JS
add_action('wp_enqueue_scripts', function() {
    wp_enqueue_style(
        'main-style',
        get_template_directory_uri() . '/assets/css/style.css',
        [],
        filemtime(get_template_directory() . '/assets/css/style.css')
    );
    // Conteneurs horizontaux en colonne sous le palier Tablette (1050 px s'il a été supprimé), juste après style.css
    wp_add_inline_style('main-style', '@media (max-width:' . obwp_column_breakpoint() . 'px){.container--horizontal{flex-direction:column}}');

    $main_script = load_child_then_parent('main.js', 'main-js');
    load_child_then_parent('animations.js', 'animations-js');
    load_child_then_parent('parallax.js', 'parallax-js');

    // Injection des options OBWP côté front
    $obwp_options = get_option('obwp_options', []);
    $custom_logo_id = get_theme_mod('custom_logo');
    $obwp_options['logo_url'] = wp_get_attachment_image_url($custom_logo_id, 'full');
    wp_localize_script($main_script, 'php', ['obwp_options' => $obwp_options]);

    wp_enqueue_script(
        'iconify',
        'https://code.iconify.design/3/3.1.1/iconify.min.js',
        [],
        null,
        true
    );
});

function load_child_then_parent(string $file, string $file_name) {
    $child_path = '';
    $child_uri  = '';

    if (str_ends_with( $file, '.js' )) {
        if (is_child_theme()) {
            $child_path = get_stylesheet_directory() . "/assets/js/$file";
            $child_uri  = get_stylesheet_directory_uri() . "/assets/js/$file";
        }

        $script_name = '';

        if (file_exists($child_path)) {
            $script_name = "$file_name-child";
            wp_enqueue_script(
                $script_name,
                $child_uri,
                [],
                filemtime($child_path),
                true
            );
        } else {
            $script_name = "$file_name-parent";
            wp_enqueue_script(
                $script_name,
                get_template_directory_uri() . "/assets/js/$file",
                [],
                filemtime(get_template_directory() . "/assets/js/$file"),
                true
            );
        }

        return $script_name;
    }
    elseif (str_ends_with($file, '.css')) {
        #css file loading
    }
}

$page_builder_script = '';

// Mode sombre de tout l'admin (bouton dans la barre d'admin, dans le page builder et dans l'écran Options du thème,
// choix commun mémorisé dans le navigateur) : la classe est posée dès le <head> pour éviter un flash blanc au chargement.
// Pas dans l'éditeur de blocs (Gutenberg, éditeur de widgets), qui a sa propre interface.
function obwp_admin_dark_available() {
    $screen = function_exists('get_current_screen') ? get_current_screen() : null;
    return !($screen && $screen->is_block_editor());
}

add_action('admin_head', function() {
    if (!obwp_admin_dark_available()) return;
    echo "<script>try{if(localStorage.getItem('obwp_builder_dark')==='1'){document.documentElement.classList.add('obwp-dark');}}catch(e){}</script>\n";
});

// Bouton lune / soleil dans la barre d'admin (icône choisie en CSS selon html.obwp-dark, voir admin.css)
add_action('admin_bar_menu', function($bar) {
    if (!is_admin() || !obwp_admin_dark_available()) return;
    $moon = '<svg class="obwp-ab-moon" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.5 8.5 0 1 0 11.1 11.1z"/></svg>';
    $sun = '<svg class="obwp-ab-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g></svg>';
    $bar->add_node([
        'id'     => 'obwp-dark-toggle',
        'parent' => 'top-secondary',
        'title'  => $moon . $sun . '<span class="screen-reader-text">Mode sombre</span>',
        'href'   => '#',
        'meta'   => ['title' => 'Mode sombre / clair'],
    ]);
}, 5);

add_action('admin_footer', function() {
    if (!obwp_admin_dark_available()) return;
    ?>
    <script>
    (function () {
        const link = document.querySelector('#wp-admin-bar-obwp-dark-toggle > .ab-item');
        if (!link) return;
        link.setAttribute('role', 'button');
        link.addEventListener('click', (event) => {
            event.preventDefault();
            const dark = !document.documentElement.classList.contains('obwp-dark');
            try { localStorage.setItem('obwp_builder_dark', dark ? '1' : '0'); } catch (e) {}
            // Page builder : met aussi à jour son bouton et les zones d'écriture TinyMCE
            if (typeof obwpApplyDarkMode === 'function') obwpApplyDarkMode(dark);
            else document.documentElement.classList.toggle('obwp-dark', dark);
            document.dispatchEvent(new CustomEvent('obwp-dark-change', { detail: { dark } }));
        });
    })();
    </script>
    <?php
});

add_action('admin_enqueue_scripts', function($hook) {
    global $post;
    
    // ENQUEUE HERE TO CSS ADMIN PAGE BLOCKS
    wp_enqueue_style(
        'admin-style',
        get_template_directory_uri() . '/assets/css/admin.css',
        [],
        filemtime(get_template_directory() . '/assets/css/admin.css')
    );

    if ($hook === 'post.php' && $post && $post->post_type === 'page') {
        // ACTIVER TINYMCE POUR LE PAGE BUILDER
        wp_enqueue_editor();

        global $page_builder_script;
        $page_builder_script = load_child_then_parent('page-builder.js', 'page-builder-js');

        // CodeMirror de WordPress pour le CSS perso (onglet Style) : réglages passés au JS, un éditeur n'est créé
        // qu'à l'ouverture de la section. false si l'utilisateur a désactivé la coloration syntaxique dans son profil
        // (on garde alors la zone de texte).
        $obwp_code_editor = wp_enqueue_code_editor(['type' => 'text/css']);
        if ($page_builder_script) {
            wp_add_inline_script($page_builder_script, 'window.obwpCodeEditorSettings = ' . wp_json_encode($obwp_code_editor) . ';', 'before');
        }

/*         wp_enqueue_script(
            'page-builder-js',
            get_template_directory_uri() . '/assets/js/page-builder.js',
            [],
            filemtime(get_template_directory() . '/assets/js/page-builder.js'),
            true
        ); */
    }
    if ($hook === 'toplevel_page_obwp-theme-options' && sanitize_key($_GET['tab'] ?? 'general') === 'general') {
        wp_enqueue_script(
            'obwp-option-page-js',
            get_template_directory_uri() . '/assets/js/obwp-option-page.js',
            [],
            filemtime(get_template_directory() . '/assets/js/obwp-option-page.js'),
            true
        );
    }

    wp_enqueue_script(
        'block-accordion-js',
        get_template_directory_uri() . '/assets/js/block-accordion.js',
        [],
        filemtime(get_template_directory() . '/assets/js/block-accordion.js'),
        true
    );

    
    wp_enqueue_script(
        'iconify',
        'https://code.iconify.design/3/3.1.1/iconify.min.js',
        [],
        null,
        true
    );
});


// ENQUEUE BLOCKS' CSS & JS (FRONT)
function obwp_enqueue_blocks_assets(array $blocks, array &$enqueued_vendors = []) {

    // Map de tous les vendors disponibles
    $vendors = [
        'embla' => [
            'handle' => 'embla-carousel',
            'src'    => get_template_directory_uri() . '/assets/js/vendors/embla-carousel.umd.js',
            'deps'   => [],
            'ver'    => '8.5.1',
        ],
        'wheel-gestures' => [
            'handle' => 'embla-wheel-gestures',
            'src'    => get_template_directory_uri() . '/assets/js/vendors/embla-carousel-wheel-gestures.umd.js',
            'deps'   => ['embla-carousel'],
            'ver'    => '3.0.3',
        ],
        // ajouter un vendor ici et c'est tout
    ];

    foreach ($blocks as $block) {
        $block_type = $block['type'] ?? null;
        if (!$block_type) continue;
        if (!empty($block['hidden'])) continue; // bloc masqué : pas affiché, donc pas ses assets (ni ceux de ses enfants)

        $child_path = '';
        $child_uri  = '';
        $parent_path = get_template_directory() . "/templates/blocks/$block_type";
        $parent_uri  = get_template_directory_uri() . "/templates/blocks/$block_type";

        if (is_child_theme()) {
            $child_path = get_stylesheet_directory() . "/templates/blocks/$block_type";
            $child_uri  = get_stylesheet_directory_uri() . "/templates/blocks/$block_type";
        }

        // Lire le config.json
        $requires = [];
        $config_path = $parent_path . '/config.json';
        if ($child_path && file_exists($child_path . '/config.json')) {
            $config_path = $child_path . '/config.json';
        }
        if (file_exists($config_path)) {
            $config = json_decode(file_get_contents($config_path), true);
            $requires = $config['requires'] ?? [];
        }

        // Enqueue les vendors requis (une seule fois chacun)
        $js_deps = [];
        foreach ($requires as $vendor_key) {
            if (!isset($vendors[$vendor_key])) continue;
            if (!in_array($vendor_key, $enqueued_vendors)) {
                $v = $vendors[$vendor_key];
                wp_enqueue_script($v['handle'], $v['src'], $v['deps'], $v['ver'], true);
                $enqueued_vendors[] = $vendor_key;
            }
            $js_deps[] = $vendors[$vendor_key]['handle'];
        }

        // CSS parent
        $parent_css = $parent_path . "/assets/css/style.css";
        $parent_css_exists = file_exists($parent_css);

        // Load child css only if it exists
        if ($child_path && file_exists($child_path . "/assets/css/style.css")) {
            wp_enqueue_style("block-$block_type-child", $child_uri . "/assets/css/style.css", $parent_css_exists ? [] : [], filemtime($child_path . "/assets/css/style.css"));
        }
        elseif ($parent_css_exists) {
            wp_enqueue_style("block-$block_type-parent", $parent_uri . "/assets/css/style.css", [], filemtime($parent_css));
        }



        // JS parent
        $parent_js = $parent_path . "/assets/js/script.js";
        $parent_js_exists = file_exists($parent_js);
        if ($parent_js_exists) {
            wp_enqueue_script("block-$block_type-parent", $parent_uri . "/assets/js/script.js", $js_deps, filemtime($parent_js), true);
        }

        // JS enfant
        if ($child_path && file_exists($child_path . "/assets/js/script.js")) {
            wp_enqueue_script("block-$block_type-child", $child_uri . "/assets/js/script.js", $parent_js_exists ? ["block-$block_type-parent"] : $js_deps, filemtime($child_path . "/assets/js/script.js"), true);
        }

        // Récursivité
        if (!empty($block['children']) && is_array($block['children'])) {
            obwp_enqueue_blocks_assets($block['children'], $enqueued_vendors);
        }
    }
}

add_action('wp_enqueue_scripts', function() {

    if (!is_singular()) return;

    global $post;
    if (!$post) return;

    $page_blocks = obwp_get_blocks_in_page($post->ID);
    if (!$page_blocks) return;

    obwp_enqueue_blocks_assets($page_blocks);
});



function add_field_btn($type, $name, $placeholder, $text, $trad) {
    ?> <button type="button" class="add-field"
        data-field-type="<?= $type ?>"
        data-field-name="<?= $name ?>"
        data-field-placeholder="<?= $placeholder ?>"
        data-field-trad="<?= $trad ?>"
    ><?= $text ?></button> <?php
}

//=============================================================================================================================================================
//                                                          4. Hooks & filters
//=============================================================================================================================================================

// ================================
//      DROITS DU PAGE BUILDER
// ================================
/**
 * Capacités OBWP, attribuées par rôle dans Options du thème > Droits (option `obwp_roles`).
 * Les administrateurs (manage_options) les ont toujours. Rien n'est écrit dans les rôles en base :
 * les capacités sont ajoutées à la volée (filtre user_has_cap), donc changer de thème ne laisse aucune trace.
 */
function obwp_get_builder_caps() {
    return [
        'obwp_manage_blocks'    => 'Ajouter, insérer, dupliquer, copier-coller, déplacer et supprimer des blocs ; modèles de blocs',
        'obwp_advanced_options' => 'Options avancées des blocs (CSS, classes, disposition, contexte couleur, pleine largeur)',
        'obwp_container_layout' => 'Mise en page des conteneurs (disposition, pleine largeur, texture)',
        'obwp_technical_blocks' => 'Blocs techniques (ancre, espace, shortcode…)',
    ];
}

// Rôles qui reçoivent chaque capacité. Par défaut (onglet jamais enregistré) : aucun rôle,
// seuls les administrateurs ont les droits du builder.
function obwp_get_roles_caps() {
    $saved = get_option('obwp_roles', null);
    if (!is_array($saved)) {
        return ['obwp_manage_blocks' => [], 'obwp_advanced_options' => [], 'obwp_container_layout' => [], 'obwp_technical_blocks' => []];
    }
    return $saved;
}

// Droits inclus dans un autre (décision de Kilian) : « Structure des blocs » donne tous les autres droits
// (sinon on déplacerait par exemple des sections sans voir les ancres qui vont avec). L'inverse n'est pas vrai.
function obwp_get_implied_caps(): array {
    return ['obwp_manage_blocks' => ['obwp_container_layout', 'obwp_advanced_options', 'obwp_technical_blocks']];
}

add_filter('user_has_cap', function($allcaps, $caps, $args, $user) {
    $builder_caps = array_keys(obwp_get_builder_caps());
    if (!array_intersect($caps, $builder_caps)) {
        return $allcaps; // aucune capacité OBWP demandée
    }

    if (!empty($allcaps['manage_options'])) {
        foreach ($builder_caps as $cap) {
            $allcaps[$cap] = true;
        }
        return $allcaps;
    }

    // L'onglet Droits fait foi : on accorde ET on retire (une capacité OBWP restée dans un rôle en base,
    // ajoutée par un plugin de gestion des rôles par exemple, ne doit pas passer outre une case décochée)
    $roles_caps = obwp_get_roles_caps();
    foreach ($builder_caps as $cap) {
        $allcaps[$cap] = (bool) array_intersect((array) $user->roles, (array) ($roles_caps[$cap] ?? []));
    }
    foreach (obwp_get_implied_caps() as $cap => $implied) {
        if (!empty($allcaps[$cap])) {
            foreach ($implied as $implied_cap) $allcaps[$implied_cap] = true;
        }
    }
    return $allcaps;
}, 10, 4);

// Champs réservés à obwp_advanced_options (CSS perso, classes, et réglages de l'onglet Style : values.style)
function obwp_get_advanced_fields() {
    return apply_filters('obwp_advanced_fields', ['custom_css', 'css_classes', 'style']);
}

function obwp_index_blocks_by_id(array $blocks, array &$index = []): array {
    foreach ($blocks as $block) {
        if (!is_array($block)) continue;
        if (!empty($block['id']) && is_string($block['id']) && !isset($index[$block['id']])) {
            $index[$block['id']] = $block;
        }
        if (!empty($block['children']) && is_array($block['children'])) {
            obwp_index_blocks_by_id($block['children'], $index);
        }
    }
    return $index;
}

/**
 * Applique les droits à la sauvegarde (le JS ne fait que masquer les boutons).
 * - Sans obwp_manage_blocks : on garde l'arbre de blocs existant (types, ordre, imbrication)
 *   et on n'y reprend que les valeurs envoyées, bloc par bloc, retrouvés par ID.
 * - Sans obwp_advanced_options : les champs avancés gardent leur ancienne valeur.
 */
// Réglages de mise en page par type de bloc : réservés au droit « Mise en page des conteneurs » (obwp_container_layout).
// Filtrable pour un bloc de thème enfant.
function obwp_get_layout_fields(): array {
    return apply_filters('obwp_layout_fields', [
        'container' => ['layout', 'full-width', 'bg', 'align'],
    ]);
}

function obwp_enforce_builder_caps(array $new_blocks, array $old_blocks): array {
    $can_structure = current_user_can('obwp_manage_blocks');
    $can_advanced  = current_user_can('obwp_advanced_options');
    $can_layout    = current_user_can('obwp_container_layout');
    $can_technical = current_user_can('obwp_technical_blocks');
    if ($can_structure && $can_advanced && $can_layout && $can_technical) {
        return $new_blocks;
    }

    $new_by_id = obwp_index_blocks_by_id($new_blocks);
    $old_by_id = obwp_index_blocks_by_id($old_blocks);
    $advanced_fields = obwp_get_advanced_fields();
    $layout_fields = obwp_get_layout_fields();
    $technical_types = $can_technical ? [] : obwp_get_technical_block_types();

    $apply = function(array $blocks, bool $from_old) use (&$apply, $new_by_id, $old_by_id, $can_advanced, $advanced_fields, $can_layout, $layout_fields, $technical_types) {
        $result = [];
        foreach ($blocks as $block) {
            if (!is_array($block)) continue;
            $id = (isset($block['id']) && is_string($block['id'])) ? $block['id'] : null;

            // Bloc technique sans le droit : il reste tel qu'enregistré (à sa place dans l'arbre), et on n'en ajoute pas
            if ($technical_types && in_array($block['type'] ?? '', $technical_types, true)) {
                if ($id !== null && isset($old_by_id[$id])) {
                    $result[] = $old_by_id[$id];
                }
                continue;
            }
            $values = $block['values'] ?? [];

            // Arbre existant : on y met le contenu modifié par l'utilisateur, et le nom du bloc (renommage ouvert à tous)
            if ($from_old && $id !== null && isset($new_by_id[$id])) {
                $values = $new_by_id[$id]['values'] ?? $values;
                unset($block['label']);
                if (isset($new_by_id[$id]['label']) && is_string($new_by_id[$id]['label']) && $new_by_id[$id]['label'] !== '') {
                    $block['label'] = mb_substr($new_by_id[$id]['label'], 0, 80);
                }
            }

            $old_values = ($id !== null && isset($old_by_id[$id]['values']) && is_array($old_by_id[$id]['values']))
                ? $old_by_id[$id]['values']
                : [];
            $locked_fields = [];
            if (!$can_advanced) {
                $locked_fields = $advanced_fields;
                // Réglages système (disposition, contexte couleur, pleine largeur), sauf ceux du droit « mise en page » (conteneur)
                $type_layout_fields = $layout_fields[$block['type'] ?? ''] ?? [];
                $locked_fields = array_merge($locked_fields, array_diff(['layout', 'color_context', 'full-width'], $type_layout_fields));
            }
            if (!$can_layout) {
                $locked_fields = array_merge($locked_fields, $layout_fields[$block['type'] ?? ''] ?? []);
            }

            if ($locked_fields && is_array($values)) {
                foreach ($locked_fields as $field) {
                    if (array_key_exists($field, $old_values)) {
                        $values[$field] = $old_values[$field];
                    } else {
                        unset($values[$field]);
                    }
                }
            }

            $block['values'] = $values;
            $block['children'] = $apply(is_array($block['children'] ?? null) ? $block['children'] : [], $from_old);
            $result[] = $block;
        }
        return $result;
    };

    return $can_structure ? $apply($new_blocks, false) : $apply($old_blocks, true);
}

// ================================
//            SAUVEGARDE
// ================================
add_action('save_post', function($post_id) {
    if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) return;
    // Révision : update_post_meta() écrirait sur la page parente, avec des droits calculés sur une révision vide
    if (wp_is_post_revision($post_id)) return;
    if (!current_user_can('edit_post', $post_id)) return;

    if (isset($_POST['_page_blocks'])) {
        $blocks_json = wp_unslash($_POST['_page_blocks']);
        $decoded = json_decode($blocks_json, true);

        if (json_last_error() === JSON_ERROR_NONE && is_array($decoded)) {
            // Droits du builder (structure, options avancées) appliqués côté serveur
            $decoded = obwp_enforce_builder_caps($decoded, obwp_get_blocks_in_page($post_id));
            // Réglages de l'onglet Style : nombres et unités autorisés seulement (includes/block-style.php)
            $decoded = obwp_sanitize_blocks_style($decoded);
            // Encode proprement le JSON, en laissant json_encode gérer les guillemets et apostrophes
            $blocks_json = json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
        } else {
            // JSON invalide : on garde la version déjà enregistrée plutôt que d'écraser la page
            error_log('OBWP : _page_blocks invalide pour le post ' . $post_id . ' (' . json_last_error_msg() . '), sauvegarde ignorée.');
            return;
        }
        
        update_post_meta($post_id, '_page_blocks', wp_slash($blocks_json));
        update_post_meta($post_id, '_page_blocks_version', OBWP_BLOCKS_FORMAT);
    }
});

// ================================
//      HISTORIQUE (RÉVISIONS WP)
// ================================
// Depuis WP 6.4, une postmeta déclarée avec revisions_enabled est copiée dans chaque révision
// et remise en place quand on restaure une révision (écran Révisions natif de WordPress).
add_action('init', function() {
    register_post_meta('page', '_page_blocks', ['single' => true, 'type' => 'string', 'revisions_enabled' => true]);
    register_post_meta('page', '_page_blocks_version', ['single' => true, 'type' => 'integer', 'revisions_enabled' => true]);
});

// Restauration d'une révision : WP remplace les métas de la page par celles de la révision (priorité 10).
// On note les blocs d'avant (priorité 5) pour :
// - garder les blocs de la page si la révision date d'avant l'historique (sans _page_blocks, WP viderait la page) ;
// - appliquer les mêmes droits qu'à l'enregistrement (sans « Structure », seules les valeurs reviennent).
add_action('wp_restore_post_revision', function($post_id) {
    $GLOBALS['obwp_blocks_before_restore'] = obwp_get_blocks_in_page($post_id);
}, 5);

add_action('wp_restore_post_revision', function($post_id, $revision_id) {
    if (!isset($GLOBALS['obwp_blocks_before_restore'])) return;
    $before = $GLOBALS['obwp_blocks_before_restore'];
    unset($GLOBALS['obwp_blocks_before_restore']);

    if (!metadata_exists('post', $revision_id, '_page_blocks')) {
        $blocks = $before;
    } else {
        $blocks = obwp_enforce_builder_caps(obwp_get_blocks_in_page($post_id), $before);
    }

    update_post_meta($post_id, '_page_blocks', wp_slash(json_encode($blocks, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)));
    update_post_meta($post_id, '_page_blocks_version', OBWP_BLOCKS_FORMAT);

    // Les métas sont remises après la révision créée par wp_update_post : on enregistre l'état restauré
    // comme nouvelle révision, comme WP le fait pour le contenu classique
    wp_save_post_revision($post_id);
}, 20, 2);

// Version lisible des blocs pour l'écran « Comparer les révisions » : une ligne par bloc et par valeur
function obwp_blocks_to_text(array $blocks, array $library, int $depth = 0): string {
    $indent = str_repeat('    ', $depth);
    $lines = [];

    // Valeur => lignes « chemin : texte » (valeurs traduites, listes de champs…)
    $flatten = function($value, string $path) use (&$flatten, &$lines, $indent) {
        if (is_array($value)) {
            foreach ($value as $key => $sub) {
                $flatten($sub, $path === '' ? (string) $key : $path . ' › ' . $key);
            }
            return;
        }
        if (is_bool($value)) {
            $value = $value ? 'oui' : 'non';
        }
        $text = trim(preg_replace('/\s+/u', ' ', html_entity_decode(wp_strip_all_tags((string) $value), ENT_QUOTES, 'UTF-8')));
        if ($text !== '') {
            $lines[] = $indent . '    ' . $path . ' : ' . $text;
        }
    };

    foreach ($blocks as $block) {
        $type = $block['type'] ?? '?';
        $name = isset($library[$type]) ? $library[$type]->display_name : $type;
        $lines[] = $indent . '■ ' . (!empty($block['label']) ? $block['label'] . ' (' . $name . ')' : $name) . (!empty($block['hidden']) ? ' [masqué]' : '');
        $flatten($block['values'] ?? [], '');
        if (!empty($block['children']) && is_array($block['children'])) {
            $lines[] = rtrim(obwp_blocks_to_text($block['children'], $library, $depth + 1));
        }
    }

    return implode("\n", array_filter($lines, 'strlen'));
}

add_filter('wp_get_revision_ui_diff', function($return, $compare_from, $compare_to) {
    if (get_post_type($compare_to->post_parent ?: $compare_to->ID) !== 'page') return $return;

    $library = obwp_get_library();
    $from = $compare_from ? obwp_blocks_to_text(obwp_get_blocks_in_page($compare_from->ID), $library) : '';
    $to = obwp_blocks_to_text(obwp_get_blocks_in_page($compare_to->ID), $library);

    $diff = wp_text_diff($from, $to, ['show_split_view' => true, 'title_left' => 'Retiré', 'title_right' => 'Ajouté']);
    if ($diff) {
        $return[] = ['id' => 'obwp_page_blocks', 'name' => 'Blocs de la page', 'diff' => $diff];
    }
    return $return;
}, 10, 3);


// Désactiver TinyMCE UNIQUEMENT côté front (pas dans l'admin)
/* add_action('wp_print_scripts', function() {
    if (!is_admin()) {
        wp_deregister_script('tinymce');
        wp_dequeue_script('editor');
        wp_dequeue_script('wp-editor');
    }
}); */




//=============================================================================================================================================================
//                                                          5. Metabox Wordpress
//=============================================================================================================================================================

// Metabox template
/* add_meta_box(
    $id,
    $title,
    $callback,
    $screen = null,
    $context = 'advanced',
    $priority = 'default',
    $callback_args = null
); */

// Main Metabox, thats the page editor. Also checks if the callback function exists.
add_action('add_meta_boxes', function() {
    $render_function = '';
    if (function_exists('render_admin_UI')) {
        $render_function = 'render_admin_UI';
    } else {
        $render_function = 'meta_box_error';
    }
    add_meta_box(
        '_page_blocks',
        'Open Builder : Blocs de la page',
        $render_function,
        'page',
        'normal',
        'high'
    );
});

// Sommaire des blocs (colonne de droite) : rempli et tenu à jour par page-builder.js
add_action('add_meta_boxes', function() {
    add_meta_box(
        'obwp_outline',
        'Sommaire des blocs',
        function() {
            echo '<div id="obwp-outline"></div>';
        },
        'page',
        'side',
        'default'
    );
});

// Display the JSON that will be saved in DB (administrateurs seulement)
add_action('add_meta_boxes', function($post) {
    if (!current_user_can('manage_options')) return;

    add_meta_box(
        'page_blocks_json',
        'JSON des blocs',
        'render_blocks_json_meta_box',
        'page',
        'side',
        'default'
    );
});

// Callback for the displayed JSON metabox
function render_blocks_json_meta_box($post) {
    $page_blocks = obwp_get_blocks_in_page($post->ID);
    ?>
    <label for="blocks-json">JSON actuel :</label>
    <?php
}

// Would be great to have a metabox to select which block to place


//=============================================================================================================================================================
//                                                               6. Updates WP
//=============================================================================================================================================================

// Charger le système de mise à jour
require_once get_template_directory() . '/includes/theme-updater.php';

// Repère visuel « LOCAL » sur les sites locaux (inerte en ligne)
require_once get_template_directory() . '/includes/local-badge.php';

/* require 'plugin-update-checker/plugin-update-checker.php';

use YahnisElsts\PluginUpdateChecker\v5\PucFactory;

$updateChecker = PucFactory::buildUpdateChecker(
    'https://github.com/ReptoEternef/Page-Builder-Wordpress.git',
    get_stylesheet_directory() . '/style.css',
    'obwp-theme'
);

$updateChecker->setBranch('main'); */




// Forcer la vérification des mises à jour (bouton de l'onglet « Mises à jour » de l'écran OBWP)
add_action('admin_init', function() {
    if (!isset($_GET['obwp_force_update_check']) || !current_user_can('manage_options')) {
        return;
    }
    check_admin_referer('obwp_force_update_check');

    global $themeUpdateChecker;
    $errors = [];
    if (isset($themeUpdateChecker)) {
        $themeUpdateChecker->checkForUpdates();
        foreach ($themeUpdateChecker->getLastRequestApiErrors() as $api_error) {
            $errors[] = is_wp_error($api_error['error']) ? $api_error['error']->get_error_message() : (string) $api_error['url'];
        }
    }
    set_transient('obwp_update_check_errors', $errors, MINUTE_IN_SECONDS);
    delete_site_transient('update_themes');

    wp_safe_redirect(admin_url('admin.php?page=obwp-theme-options&tab=updates&checked=1'));
    exit;
});