<?php
use Timber\Timber;

// Contexte global
$context = Timber::context();
$post_id = get_the_ID();

// Récupération des blocks JSON
$blocks = obwp_get_blocks_in_page($post_id); // JSON corrompu : tableau vide ; anciens formats migrés

// Récupère tous les blocs disponibles (Text, Movie, etc.)
$availableBlocks = obwp_get_library();

$rendered_blocks = [];

//var_dump($blocks);


function render_block_context($block, $availableBlocks) {
    $type = $block['type'] ?? 'default';

    $block['values'] = $block['values'] ?? [];
    $block['values']['layout'] = $block['values']['layout'] ?? 'default';
    $block['children'] = $block['children'] ?? [];
    $block['id'] = $block['id'] ?? [];

    // Rendu des enfants
    $renderedChildren = [];
    foreach ($block['children'] as $child) {
        if (!empty($child['hidden'])) continue; // bloc masqué dans le builder (bouton œil)
        $renderedChildren[] = render_block_context($child, $availableBlocks);
    }

    if (!isset($availableBlocks[$type])) {
        return [
            'type' => $type,
            'html' => "<div style='color:red;'>⚠️ Bloc inconnu : $type</div>",
            'values' => $block,
            'children' => $renderedChildren,
            'options'  => [],
        ];
    }

    $instance = $availableBlocks[$type];

    ob_start();
    $instance->renderFrontend($block);
    $html = ob_get_clean();

    return [
        'type' => $type,
        'html' => $html,
        'values' => $block['values'],
        'id' => $block['id'] ?? null,
        'children' => $renderedChildren,
        'options'  => $instance->options ?? [],
        // Calque de fond du conteneur (image, overlay, flou, motif), vide sinon
        'bg_html'  => $type === 'container' ? obwp_bg_html($block) : '',
    ];
}

function collect_blocks_css($blocks) {
    $all_css = '';
    foreach ($blocks as $block) {
        if (!empty($block['hidden'])) continue; // bloc masqué : ni lui ni ses enfants
        // Onglet Style (espacements, arrondi), avant le CSS perso pour qu'il garde le dernier mot
        $all_css .= obwp_block_style_css($block);
        if (($block['type'] ?? '') === 'container') $all_css .= obwp_bg_css($block) . obwp_container_align_css($block);
        if (!empty($block['values']['custom_css'])) {
            $id = $block['id'];
            $css = str_replace('##', '#' . $id, $block['values']['custom_css']);
            $all_css .= $css . "\n";
        }
        // Récursion sur les enfants
        if (!empty($block['children'])) {
            $all_css .= collect_blocks_css($block['children']);
        }
    }
    return $all_css;
}

add_action('wp_head', function() use ($blocks) {
    $all_css = collect_blocks_css($blocks);
    if ($all_css) {
        echo '<style>' . $all_css . '</style>';
    }
});


$rendered_blocks = [];
foreach ($blocks as $block) {
    if (!empty($block['hidden'])) continue; // bloc masqué dans le builder (bouton œil) : gardé dans le JSON, pas affiché
    $rendered_blocks[] = render_block_context($block, $availableBlocks);
}
/* var_dump($rendered_blocks);
exit(); */

$context['rendered_blocks'] = $rendered_blocks;

// Rendu du builder
Timber::render('page-builder.twig', $context);