<?php
/**
 * Modèles de blocs : un bloc (souvent un conteneur avec ses enfants) enregistré pour être réinséré sur n'importe
 * quelle page du site, depuis « Ajouter un bloc » > Mes modèles. Une insertion crée une copie indépendante
 * (nouveaux IDs, aucune synchronisation avec le modèle). Le copier / coller entre pages est entièrement côté JS.
 *
 * Stockage : type de contenu caché obwp_block_tpl (titre = nom du modèle), blocs dans la postmeta _page_blocks
 * (+ _page_blocks_version), comme une page : la lecture passe par obwp_get_blocks_in_page() et ses migrations.
 * Créer, renommer, supprimer, importer, insérer : droit « Structure des blocs » (obwp_manage_blocks).
 */

add_action('init', function() {
    register_post_type('obwp_block_tpl', [
        'label'        => 'Modèles de blocs',
        'public'       => false,
        'show_ui'      => false,
        'show_in_rest' => false,
        'rewrite'      => false,
        'query_var'    => false,
        'supports'     => ['title'],
    ]);
});

// Modèles du site pour le builder : [{ id, name, blocks }], triés par nom
function obwp_get_block_templates(): array {
    $posts = get_posts([
        'post_type'      => 'obwp_block_tpl',
        'post_status'    => 'publish',
        'posts_per_page' => 200,
        'orderby'        => 'title',
        'order'          => 'ASC',
        'no_found_rows'  => true,
    ]);
    $templates = [];
    foreach ($posts as $post) {
        $blocks = obwp_get_blocks_in_page($post->ID);
        if (!$blocks) continue;
        $templates[] = ['id' => (int) $post->ID, 'name' => $post->post_title, 'blocks' => $blocks];
    }
    return $templates;
}

// Nettoie des blocs reçus du navigateur : forme attendue (id, type, label, hidden, values, children),
// types connus de ce site seulement ($skipped compte les blocs retirés), puis droits et réglages de style
// comme à la sauvegarde d'une page.
function obwp_clean_template_blocks($blocks, int &$skipped = 0): array {
    $library = obwp_get_library();
    $clean = function($list) use (&$clean, &$skipped, $library) {
        $result = [];
        foreach (is_array($list) ? $list : [] as $block) {
            if (!is_array($block) || !is_string($block['type'] ?? null) || !isset($library[$block['type']])) {
                $skipped++;
                continue;
            }
            $item = [
                'id'     => is_string($block['id'] ?? null) ? $block['id'] : '',
                'type'   => $block['type'],
                'values' => (isset($block['values']) && is_array($block['values'])) ? $block['values'] : [],
            ];
            if (is_string($block['label'] ?? null) && trim($block['label']) !== '') {
                $item['label'] = mb_substr(trim($block['label']), 0, 80);
            }
            if (($block['hidden'] ?? false) === true) {
                $item['hidden'] = true;
            }
            $item['children'] = $clean($block['children'] ?? []);
            $result[] = $item;
        }
        return $result;
    };
    $blocks = $clean($blocks);
    // Nouveau contenu (aucun bloc existant) : sans un droit, ses champs sont retirés, comme pour un bloc ajouté à une page
    $blocks = obwp_enforce_builder_caps($blocks, []);
    return obwp_sanitize_blocks_style($blocks);
}

function obwp_clean_template_name($name): string {
    return mb_substr(trim(sanitize_text_field(wp_unslash((string) $name))), 0, 80);
}

// Nonce et droits, communs à toutes les actions AJAX des modèles
function obwp_block_templates_check() {
    check_ajax_referer('obwp_block_templates', 'nonce');
    if (!current_user_can('edit_pages') || !current_user_can('obwp_manage_blocks')) {
        wp_send_json_error(['message' => 'droits insuffisants.'], 403);
    }
}

// Modèle existant (bon type de contenu), sinon erreur
function obwp_block_template_post(int $id): WP_Post {
    $post = $id ? get_post($id) : null;
    if (!$post || $post->post_type !== 'obwp_block_tpl') {
        wp_send_json_error(['message' => 'modèle introuvable (supprimé depuis un autre onglet ?).'], 404);
    }
    return $post;
}

// Crée le modèle, ou remplace le modèle $id. Renvoie l'ID, ou une WP_Error.
function obwp_store_block_template(string $name, array $blocks, int $id = 0) {
    $postarr = ['post_type' => 'obwp_block_tpl', 'post_status' => 'publish', 'post_title' => wp_slash($name)];
    if ($id) {
        $postarr['ID'] = $id;
        $id = wp_update_post($postarr, true);
    } else {
        $id = wp_insert_post($postarr, true);
    }
    if (is_wp_error($id)) return $id;
    update_post_meta($id, '_page_blocks', wp_slash(json_encode($blocks, JSON_UNESCAPED_UNICODE)));
    update_post_meta($id, '_page_blocks_version', OBWP_BLOCKS_FORMAT);
    return (int) $id;
}

function obwp_block_template_response(int $id): array {
    return ['id' => $id, 'name' => get_post_field('post_title', $id), 'blocks' => obwp_get_blocks_in_page($id)];
}

// Enregistrer un bloc comme modèle (id > 0 : remplacer ce modèle)
add_action('wp_ajax_obwp_save_block_template', function() {
    obwp_block_templates_check();
    $name = obwp_clean_template_name($_POST['name'] ?? '');
    if ($name === '') wp_send_json_error(['message' => 'le nom est vide.'], 400);

    $id = (int) ($_POST['id'] ?? 0);
    if ($id) obwp_block_template_post($id);

    $blocks = obwp_clean_template_blocks(json_decode(wp_unslash($_POST['blocks'] ?? ''), true));
    if (!$blocks) wp_send_json_error(['message' => 'rien à enregistrer.'], 400);

    $id = obwp_store_block_template($name, $blocks, $id);
    if (is_wp_error($id)) wp_send_json_error(['message' => $id->get_error_message()], 500);
    wp_send_json_success(obwp_block_template_response($id));
});

add_action('wp_ajax_obwp_rename_block_template', function() {
    obwp_block_templates_check();
    $post = obwp_block_template_post((int) ($_POST['id'] ?? 0));
    $name = obwp_clean_template_name($_POST['name'] ?? '');
    if ($name === '') wp_send_json_error(['message' => 'le nom est vide.'], 400);

    $result = wp_update_post(['ID' => $post->ID, 'post_title' => wp_slash($name)], true);
    if (is_wp_error($result)) wp_send_json_error(['message' => $result->get_error_message()], 500);
    wp_send_json_success(['id' => (int) $post->ID, 'name' => get_post_field('post_title', $post->ID)]);
});

add_action('wp_ajax_obwp_delete_block_template', function() {
    obwp_block_templates_check();
    $post = obwp_block_template_post((int) ($_POST['id'] ?? 0));
    if (!wp_delete_post($post->ID, true)) wp_send_json_error(['message' => 'suppression impossible.'], 500);
    wp_send_json_success(['id' => (int) $post->ID]);
});

// Import d'un fichier exporté depuis un autre site : [{ name, blocks }]. Toujours de nouveaux modèles
// (un nom déjà pris reçoit un suffixe « (2) »), les blocs de types absents de ce site sont retirés.
add_action('wp_ajax_obwp_import_block_templates', function() {
    obwp_block_templates_check();
    $items = json_decode(wp_unslash($_POST['templates'] ?? ''), true);
    if (!is_array($items) || !$items) wp_send_json_error(['message' => 'fichier vide ou illisible.'], 400);
    if (count($items) > 200) wp_send_json_error(['message' => 'trop de modèles dans ce fichier (200 au plus).'], 400);

    $taken = array_map('mb_strtolower', wp_list_pluck(obwp_get_block_templates(), 'name'));
    $imported = [];
    $skipped = 0;
    foreach ($items as $item) {
        if (!is_array($item)) continue;
        $blocks = obwp_clean_template_blocks($item['blocks'] ?? [], $skipped);
        if (!$blocks) continue;
        $base = obwp_clean_template_name(is_string($item['name'] ?? null) ? $item['name'] : '') ?: 'Modèle importé';
        $name = $base;
        for ($n = 2; in_array(mb_strtolower($name), $taken, true); $n++) {
            $name = mb_substr($base, 0, 74) . ' (' . $n . ')';
        }
        $id = obwp_store_block_template($name, $blocks);
        if (is_wp_error($id)) continue;
        $taken[] = mb_strtolower($name);
        $imported[] = obwp_block_template_response($id);
    }
    if (!$imported) wp_send_json_error(['message' => 'aucun modèle importable (types de blocs absents de ce site ?).'], 400);
    wp_send_json_success(['templates' => $imported, 'skipped' => $skipped]);
});
