<?php
function render_admin_UI($post) {
    $post = get_post();
    $obwp_options = get_option('obwp_options', []);
    $available_langs = obwp_get_available_langs();

    $current_user = wp_get_current_user();
    $role = $current_user->roles[0];

    // Get library of all available blocks
    $blocks_library = obwp_get_library();

    // BLOCKS INIT
    $page_blocks = obwp_get_blocks_in_page($post->ID);
    if (!is_array($page_blocks)) {
        $page_blocks = [];
    }
    
    // TOOLBAR / HIDDEN INPUT (dropdown / buttons / '_page_blocks' hidden input)
    // Hidden input stores a JSON created in JS of data/values from blocks. Avoids AJAX / useless server requests
    ?> 
    <div class="obwp-toolbar">
        <!-- dropdown -->
        <?php obwp_dropdown_block_selector($blocks_library); ?>
        <!-- buttons -->
        <button type="button" id="add_block_btn"><span class="dashicons dashicons-plus-alt2"></span> Ajouter</button>
        <!-- language selector -->
        <?php obwp_dropdown_lang_selector($available_langs); ?>
        <!-- hidden input -->
        <input type="text" hidden name="_page_blocks" id="blocks_data" value="<?php echo esc_attr(json_encode($page_blocks ?: [])); ?>"></input>
        <!-- version du format, reprise par l'autosave de WP pour l'aperçu (l'enregistrement utilise la constante) -->
        <input type="hidden" name="_page_blocks_version" value="<?php echo (int) OBWP_BLOCKS_FORMAT; ?>">
    </div>
    <?php

    // BLOCKS LIBRARY FOR JS
    $library_array = (array) $blocks_library;
    foreach ($library_array as $block) {
        $block_array = (array) $block;
        $type = $block_array['type'];
        $blocks_library[$type]->html = $blocks_library[$type]->getHTML();
    }

    // Get the right script name (depending on parent or child page-builder.js)
    global $page_builder_script;

    wp_localize_script($page_builder_script, 'php', [
        'ajaxurl' => admin_url('admin-ajax.php'),
        'pageBlocks' => $page_blocks,
        'blocksLibrary' => $blocks_library,
        'obwp_options' => $obwp_options,
        'user_role' => $role,
        // Droits du builder (Options du thème > Droits). wp_localize_script envoie "1" ou "".
        'can_manage_blocks' => current_user_can('obwp_manage_blocks'),
        'can_advanced_options' => current_user_can('obwp_advanced_options'),
        'can_container_layout' => current_user_can('obwp_container_layout'),
        'can_technical_blocks' => current_user_can('obwp_technical_blocks'),
        // Motifs de fond du conteneur (onglet Style), clé => libellé
        'bg_patterns' => array_map(fn($pattern) => (string) ($pattern['label'] ?? ''), obwp_get_bg_patterns()),
        // Couleurs du thème proposées dans les réglages de couleur (filtre obwp_theme_colors, vide par défaut)
        'theme_colors' => obwp_get_theme_colors(),
        // Paliers d'écran de l'onglet Style (Options du thème > Breakpoints), du plus large au plus étroit
        'breakpoints' => obwp_get_breakpoints(),
        // Modèles de blocs (includes/block-templates.php) et version du format, vérifiée au collage
        'block_templates' => current_user_can('obwp_manage_blocks') ? obwp_get_block_templates() : [],
        'templates_nonce' => wp_create_nonce('obwp_block_templates'),
        'blocks_format' => OBWP_BLOCKS_FORMAT,
    ]);

    // RENDER ADMIN
    if (is_array($page_blocks)) {
        foreach ($page_blocks as $block) {
            $type = $block['type'] ?? '';
            if (isset($blocks_library[$type])) {
                $blocks_library[$type]->SetValues($block['values'] ?? []);
            }
        }
    }
}