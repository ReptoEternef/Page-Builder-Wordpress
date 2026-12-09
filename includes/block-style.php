<?php
/**
 * Onglet Style des blocs : réglages enregistrés dans values.style, nettoyés à la sauvegarde
 * et transformés en CSS dans le <style> du wp_head (collect_blocks_css(), page.php).
 *
 * Stockage (seules les valeurs remplies sont enregistrées) :
 *   "style": { "base": {
 *       "margin":  { "top": 0, "right": 0, "bottom": 40, "left": 0, "unit": "px" },
 *       "padding": { ... },
 *       "radius":  { "tl": 12, "tr": 12, "br": 12, "bl": 12, "unit": "px" },
 *       "border":  { "top": 1, "right": 1, "bottom": 1, "left": 1, "unit": "px", "style": "solid", "color": "#dddddd" },
 *       "shadow":  { "type": "outset", "x": 0, "y": 4, "blur": 12, "spread": 0, "color": "#000000", "opacity": 25 },
 *       "width":   { "value": 800, "unit": "px", "align": "center" },      (largeur max du bloc)
 *       "content_width": { "value": 1400, "unit": "px" }                  (conteneur : largeur des blocs « contenus »)
 *   },
 *   "hover": {                                                              (survol, tous écrans)
 *       "border": { "color": "#ffffff" } ou { "gradient": { ... } },
 *       "shadow": { ... } ou { "type": "none" },
 *       "lift": 6, "scale": 103, "duration": 300                            (px vers le haut, %, ms)
 *   } }
 * Dégradé de bordure (border.gradient) : { "angle": 90, "stops": [ { "color": "#ff0000", "pos": 0 }, { "color": "@primary" } ] }
 * ("pos" en %, facultatif ; 2 couleurs minimum, 20 au plus).
 * Couleurs : "#rrggbb", ou "@slug" pour une couleur du thème (obwp_get_theme_colors(), filtre obwp_theme_colors).
 * "base" = tous les écrans. Paliers d'écran (Options du thème > Breakpoints, includes/breakpoints.php) dans
 * "bp" : { "tablet": { ... }, "mobile": { ... } }, mêmes clés que "base" mais seulement margin, padding, width,
 * content_width, text_align, les gaps, et "hide": true (bloc masqué sur cet écran). Clé absente = valeur de l'écran
 * au-dessus. Un @media (max-width) par palier, du plus large au plus étroit (obwp_block_breakpoints_css()).
 *
 * Gaps (écarts entre les éléments d'un bloc), déclarés dans son config.json et rangés dans "base" sous leur nom :
 *   "gaps": [ { "name": "gap", "label": "Gap entre titre et sous-titre" } ]
 *   → "style": { "base": { "gap": { "value": 8, "unit": "px" } } }
 * - "mode" : "stack" (défaut) = marge entre éléments qui se suivent ; "flex" = propriété CSS gap.
 * - "selector" : où sont les éléments. Défaut "> *" (élément racine du view.twig) en stack, "&" (le bloc lui-même) en flex.
 *   "&" = le <div id> du bloc ; plusieurs sélecteurs séparés par des virgules.
 */

// Groupes de réglages : clés acceptées, unités (la première = unité par défaut), bornes
function obwp_style_schema(): array {
    return [
        'margin'  => ['keys' => ['top', 'right', 'bottom', 'left'], 'units' => ['px', 'rem', 'em', '%', 'vh', 'vw'], 'min' => -2000, 'max' => 2000],
        'padding' => ['keys' => ['top', 'right', 'bottom', 'left'], 'units' => ['px', 'rem', 'em', '%', 'vh', 'vw'], 'min' => 0, 'max' => 2000],
        'radius'  => ['keys' => ['tl', 'tr', 'br', 'bl'], 'units' => ['px', 'rem', 'em', '%'], 'min' => 0, 'max' => 2000],
        // Épaisseur de la bordure par côté (+ "style" et "color", voir obwp_sanitize_block_style())
        'border'  => ['keys' => ['top', 'right', 'bottom', 'left'], 'units' => ['px', 'rem', 'em'], 'min' => 0, 'max' => 200],
    ];
}

// Noms réservés dans "base" : un gap de config.json ne peut pas les prendre
function obwp_style_reserved_names(): array {
    return array_merge(array_keys(obwp_style_schema()), ['shadow', 'width', 'content_width', 'text_align', 'hide']);
}

// Dégradé linéaire : angle (deg) + couleurs (2 à 20), position en % facultative
function obwp_sanitize_gradient($in): ?array {
    if (!is_array($in) || empty($in['stops']) || !is_array($in['stops'])) return null;
    $stops = [];
    foreach (array_slice(array_values($in['stops']), 0, 20) as $stop) {
        if (!is_array($stop) || !($color = obwp_style_color($stop['color'] ?? ''))) continue;
        $clean = ['color' => $color];
        if (isset($stop['pos']) && $stop['pos'] !== '' && ($pos = obwp_bg_int($stop['pos'], 0, 100)) !== null) $clean['pos'] = $pos;
        $stops[] = $clean;
    }
    if (count($stops) < 2) return null;
    return ['angle' => obwp_bg_int($in['angle'] ?? null, 0, 360) ?? 90, 'stops' => $stops];
}

function obwp_gradient_css(array $gradient): string {
    $parts = array_map(fn($stop) => obwp_style_color_css($stop['color']) . (isset($stop['pos']) ? ' ' . $stop['pos'] . '%' : ''), $gradient['stops']);
    return 'linear-gradient(' . $gradient['angle'] . 'deg,' . implode(',', $parts) . ')';
}

// Ombre (extérieure / intérieure), en px ; null si pas d'ombre
function obwp_sanitize_shadow($shadow): ?array {
    if (!is_array($shadow) || !in_array($shadow['type'] ?? '', ['outset', 'inset'], true)) return null;
    return [
        'type'    => $shadow['type'],
        'x'       => obwp_bg_int($shadow['x'] ?? null, -200, 200) ?? 0,
        'y'       => obwp_bg_int($shadow['y'] ?? null, -200, 200) ?? 4,
        'blur'    => obwp_bg_int($shadow['blur'] ?? null, 0, 200) ?? 12,
        'spread'  => obwp_bg_int($shadow['spread'] ?? null, -200, 200) ?? 0,
        'color'   => obwp_style_color($shadow['color'] ?? '') ?: '#000000',
        'opacity' => obwp_bg_int($shadow['opacity'] ?? null, 0, 100) ?? 25,
    ];
}

// Réglages au survol (values.style.hover) : seulement ce qui ne bouge pas la mise en page autour du bloc
function obwp_sanitize_style_hover($in): array {
    if (!is_array($in)) return [];
    $out = [];
    $border = $in['border'] ?? null;
    if (is_array($border)) {
        if ($gradient = obwp_sanitize_gradient($border['gradient'] ?? null)) $out['border'] = ['gradient' => $gradient];
        elseif ($color = obwp_style_color($border['color'] ?? '')) $out['border'] = ['color' => $color];
    }
    if (($in['shadow']['type'] ?? '') === 'none') $out['shadow'] = ['type' => 'none'];
    elseif ($shadow = obwp_sanitize_shadow($in['shadow'] ?? null)) $out['shadow'] = $shadow;
    if ($lift = obwp_bg_int($in['lift'] ?? null, -100, 100)) $out['lift'] = $lift;
    $scale = obwp_bg_int($in['scale'] ?? null, 50, 150);
    if ($scale && $scale !== 100) $out['scale'] = $scale;
    if (isset($in['duration']) && ($duration = obwp_bg_int($in['duration'], 0, 3000)) !== null) $out['duration'] = $duration;
    return $out;
}

function obwp_width_units(): array {
    return ['px', '%', 'rem', 'em', 'vw'];
}

// Largeur nettoyée : { value, unit } (+ "align" pour la largeur du bloc), ou null
function obwp_sanitize_style_width($in, bool $with_align): ?array {
    if (!is_array($in) || !isset($in['value']) || !is_numeric($in['value'])) return null;
    $number = max(0, min(5000, (float) $in['value']));
    if (!$number) return null;
    $out = [
        'value' => ($number == (int) $number) ? (int) $number : round($number, 3),
        'unit'  => in_array($in['unit'] ?? '', obwp_width_units(), true) ? $in['unit'] : 'px',
    ];
    if ($with_align) $out['align'] = in_array($in['align'] ?? '', ['left', 'center', 'right'], true) ? $in['align'] : 'center';
    return $out;
}

function obwp_border_styles(): array {
    return ['solid', 'dashed', 'dotted', 'double'];
}

/**
 * Couleurs du thème proposées dans les réglages de couleur. Remplies par l'onglet Options du thème > Couleurs
 * (includes/theme-colors.php : :root du CSS enfant + ajustements). Un thème enfant peut en ajouter avec le filtre obwp_theme_colors :
 *   add_filter('obwp_theme_colors', fn($colors) => $colors + [
 *       'primary' => ['label' => 'Principale', 'value' => 'var(--primary)', 'preview' => '#1d3557'],
 *       'accent'  => ['label' => 'Accent', 'value' => '#e4572e'],
 *   ]);
 * 'hidden' => true : couleur non proposée dans les sélecteurs, mais toujours résolue pour les blocs qui l'utilisent.
 * Le JSON garde "@primary" : changer la couleur dans le thème met à jour tous les blocs qui l'utilisent.
 */
function obwp_get_theme_colors(): array {
    $out = [];
    foreach ((array) apply_filters('obwp_theme_colors', []) as $slug => $color) {
        if (!is_string($slug) || !preg_match('/^[a-z0-9_-]{1,40}$/', $slug) || !is_array($color)) continue;
        $value = is_string($color['value'] ?? null) ? trim($color['value']) : '';
        if (!obwp_bg_hex($value) && !preg_match('/^var\(--[A-Za-z0-9_-]+\)$/', $value)) continue;
        $out[$slug] = ['label' => is_string($color['label'] ?? null) ? $color['label'] : $slug, 'value' => $value];
        // Aperçu dans l'admin, où les variables CSS du thème n'existent pas
        if ($preview = obwp_bg_hex($color['preview'] ?? '')) $out[$slug]['preview'] = $preview;
        if (!empty($color['hidden'])) $out[$slug]['hidden'] = true;
    }
    return $out;
}

// Couleur enregistrée : "#rrggbb" ou "@slug" d'une couleur du thème qui existe ; sinon ''
function obwp_style_color($value): string {
    if (!is_string($value)) return '';
    if ($value !== '' && $value[0] === '@') {
        return isset(obwp_get_theme_colors()[substr($value, 1)]) ? $value : '';
    }
    return obwp_bg_hex($value);
}

// Couleur enregistrée -> valeur CSS
function obwp_style_color_css(string $color): string {
    if ($color !== '' && $color[0] === '@') {
        return obwp_get_theme_colors()[substr($color, 1)]['value'] ?? 'transparent';
    }
    return $color;
}

// Couleur avec opacité (0-100) : rgba() pour un hexa, color-mix() pour une variable du thème
function obwp_style_color_alpha(string $color, int $opacity): string {
    $css = obwp_style_color_css($color);
    $alpha = obwp_style_number($opacity / 100);
    if (preg_match('/^#([0-9a-f]{3}|[0-9a-f]{6})$/i', $css, $m)) {
        $hex = strlen($m[1]) === 3 ? preg_replace('/(.)/', '$1$1', $m[1]) : $m[1];
        [$r, $g, $b] = array_map('hexdec', str_split($hex, 2));
        return "rgba($r,$g,$b,$alpha)";
    }
    return 'color-mix(in srgb, ' . $css . ' ' . $opacity . '%, transparent)';
}

// Unités d'un écart (la première = défaut)
function obwp_gap_units(): array {
    return ['px', 'rem', 'em', '%', 'vh', 'vw'];
}

// "gaps" d'un config.json : entrées valides seulement (nom libre sauf margin / padding / radius)
function obwp_normalize_gaps(array $gaps): array {
    $out = [];
    foreach ($gaps as $gap) {
        if (!is_array($gap) || empty($gap['name']) || !is_string($gap['name'])) continue;
        $name = $gap['name'];
        if (!preg_match('/^[a-z][a-z0-9_]{0,30}$/', $name) || in_array($name, obwp_style_reserved_names(), true)) continue;
        $mode = (($gap['mode'] ?? '') === 'flex') ? 'flex' : 'stack';
        $selector = (isset($gap['selector']) && is_string($gap['selector']) && trim($gap['selector']) !== '')
            ? trim(str_replace(['{', '}', '<', ';'], '', $gap['selector']))
            : ($mode === 'flex' ? '&' : '> *');
        $out[] = [
            'name'     => $name,
            'label'    => (isset($gap['label']) && is_string($gap['label'])) ? $gap['label'] : $name,
            'mode'     => $mode,
            'selector' => $selector,
        ];
    }
    return $out;
}

// Groupes de obwp_style_schema() réglables par palier d'écran (le reste est commun à tous les écrans)
function obwp_style_responsive_groups(): array {
    return ['margin', 'padding'];
}

// Un état de values.style ("base", ou un palier de "bp" si $responsive) : nombres bornés et unités de la liste
function obwp_sanitize_style_state($state, bool $responsive): array {
    if (!is_array($state)) return [];
    $out = [];
    foreach (obwp_style_schema() as $group => $def) {
        if ($responsive && !in_array($group, obwp_style_responsive_groups(), true)) continue;
        $in = $state[$group] ?? null;
        if (!is_array($in)) continue;
        $values = [];
        foreach ($def['keys'] as $key) {
            if (!isset($in[$key]) || !is_numeric($in[$key])) continue;
            $number = max($def['min'], min($def['max'], (float) $in[$key]));
            $values[$key] = ($number == (int) $number) ? (int) $number : round($number, 3);
        }
        if (!$values) continue;
        $values['unit'] = (isset($in['unit']) && in_array($in['unit'], $def['units'], true)) ? $in['unit'] : $def['units'][0];
        if ($group === 'border') {
            $values['style'] = in_array($in['style'] ?? '', obwp_border_styles(), true) ? $in['style'] : 'solid';
            if ($color = obwp_style_color($in['color'] ?? '')) $values['color'] = $color;
            if ($gradient = obwp_sanitize_gradient($in['gradient'] ?? null)) $values['gradient'] = $gradient;
        }
        $out[$group] = $values;
    }
    if (in_array($state['text_align'] ?? '', ['left', 'center', 'right', 'justify'], true)) $out['text_align'] = $state['text_align'];
    if ($width = obwp_sanitize_style_width($state['width'] ?? null, true)) $out['width'] = $width;
    if ($width = obwp_sanitize_style_width($state['content_width'] ?? null, false)) $out['content_width'] = $width;
    if (!$responsive && ($shadow = obwp_sanitize_shadow($state['shadow'] ?? null))) $out['shadow'] = $shadow;
    if ($responsive && !empty($state['hide'])) $out['hide'] = true;
    // Gaps (noms déclarés dans les config.json) : { value, unit }
    foreach ($state as $name => $in) {
        if (!is_string($name) || in_array($name, obwp_style_reserved_names(), true) || !preg_match('/^[a-z][a-z0-9_]{0,30}$/', $name)) continue;
        if (!is_array($in) || !isset($in['value']) || !is_numeric($in['value'])) continue;
        $number = max(0, min(2000, (float) $in['value']));
        $out[$name] = [
            'value' => ($number == (int) $number) ? (int) $number : round($number, 3),
            'unit'  => (isset($in['unit']) && in_array($in['unit'], obwp_gap_units(), true)) ? $in['unit'] : obwp_gap_units()[0],
        ];
    }
    return $out;
}

// Garde uniquement des nombres bornés et des unités de la liste : rien d'autre ne peut arriver dans le CSS
function obwp_sanitize_block_style($style): array {
    if (!is_array($style)) return [];
    $clean = [];
    if ($base = obwp_sanitize_style_state($style['base'] ?? null, false)) $clean['base'] = $base;
    // Paliers par identifiant, y compris ceux qui n'existent plus : leurs valeurs sont gardées (pas appliquées),
    // et reviennent si le palier est recréé
    if (!empty($style['bp']) && is_array($style['bp'])) {
        foreach (array_slice($style['bp'], 0, 20, true) as $slug => $state) {
            if (!obwp_is_breakpoint_slug($slug)) continue;
            if ($state = obwp_sanitize_style_state($state, true)) $clean['bp'][$slug] = $state;
        }
    }
    if ($hover = obwp_sanitize_style_hover($style['hover'] ?? null)) $clean['hover'] = $hover;
    return $clean;
}

// À la sauvegarde : nettoie values.style et values.bg de chaque bloc (et les retire s'ils sont vides)
function obwp_sanitize_blocks_style(array $blocks): array {
    foreach ($blocks as $i => $block) {
        if (!is_array($block)) continue;
        if (isset($block['values']) && is_array($block['values'])) {
            $sanitizers = ['style' => 'obwp_sanitize_block_style', 'bg' => 'obwp_sanitize_block_bg'];
            if (($block['type'] ?? '') === 'container') $sanitizers['align'] = 'obwp_sanitize_container_align';
            foreach ($sanitizers as $key => $sanitize) {
                if (!array_key_exists($key, $block['values'])) continue;
                $clean = $sanitize($block['values'][$key]);
                if ($clean) {
                    $blocks[$i]['values'][$key] = $clean;
                } else {
                    unset($blocks[$i]['values'][$key]);
                }
            }
        }
        if (!empty($block['children']) && is_array($block['children'])) {
            $blocks[$i]['children'] = obwp_sanitize_blocks_style($block['children']);
        }
    }
    return $blocks;
}

function obwp_style_number($number): string {
    $text = rtrim(rtrim(sprintf('%.3F', (float) $number), '0'), '.');
    return ($text === '-0' || $text === '') ? '0' : $text;
}

// Déclarations CSS d'un breakpoint (déjà nettoyé)
function obwp_style_declarations(array $style): array {
    $declarations = [];
    foreach (['margin', 'padding'] as $property) {
        if (empty($style[$property])) continue;
        $unit = $style[$property]['unit'];
        foreach (['top', 'right', 'bottom', 'left'] as $side) {
            if (isset($style[$property][$side])) {
                $declarations[] = $property . '-' . $side . ':' . obwp_style_number($style[$property][$side]) . $unit;
            }
        }
    }
    if (!empty($style['radius'])) {
        $unit = $style['radius']['unit'];
        $corners = ['tl' => 'top-left', 'tr' => 'top-right', 'br' => 'bottom-right', 'bl' => 'bottom-left'];
        foreach ($corners as $key => $corner) {
            if (isset($style['radius'][$key])) {
                $declarations[] = 'border-' . $corner . '-radius:' . obwp_style_number($style['radius'][$key]) . $unit;
            }
        }
    }
    if (!empty($style['border'])) {
        // Les quatre côtés sont écrits (0 si vide) : border-style seul donnerait 3 px aux côtés non réglés
        $unit = $style['border']['unit'];
        foreach (['top', 'right', 'bottom', 'left'] as $side) {
            $declarations[] = 'border-' . $side . '-width:' . obwp_style_number($style['border'][$side] ?? 0) . ($style['border'][$side] ?? 0 ? $unit : '');
        }
        $declarations[] = 'border-style:' . $style['border']['style'];
        if (!empty($style['border']['color'])) $declarations[] = 'border-color:' . obwp_style_color_css($style['border']['color']);
    }
    return $declarations;
}

// Valeur de box-shadow d'une ombre nettoyée
function obwp_style_shadow_value(array $shadow): string {
    $parts = [];
    foreach (['x', 'y', 'blur', 'spread'] as $key) {
        $parts[] = $shadow[$key] ? $shadow[$key] . 'px' : '0';
    }
    return ($shadow['type'] === 'inset' ? 'inset ' : '') . implode(' ', $parts) . ' '
        . obwp_style_color_alpha($shadow['color'], (int) $shadow['opacity']);
}

// Ombre intérieure d'un conteneur à fond : elle serait cachée par le calque .obwp-bg, elle va sur ce calque
function obwp_shadow_on_bg_layer(array $block, array $style, string $state = 'base'): bool {
    return ($style[$state]['shadow']['type'] ?? '') === 'inset' && ($block['type'] ?? '') === 'container'
        && obwp_sanitize_block_bg($block['values']['bg'] ?? null);
}

// Durée des transitions de survol (ms), ou null si le bloc n'a aucun réglage de survol
function obwp_hover_duration(array $block, array $style): ?int {
    $hover = $style['hover'] ?? [];
    $bg_hover = ($block['type'] ?? '') === 'container' ? (obwp_sanitize_block_bg($block['values']['bg'] ?? null)['hover'] ?? []) : [];
    if (!array_diff_key($hover, ['duration' => 1]) && !$bg_hover) return null;
    return $hover['duration'] ?? 300;
}

// Sélecteurs d'un écart, à partir du <div id> du bloc ("&" = le bloc lui-même)
function obwp_gap_selectors(string $root, string $selector): array {
    $out = [];
    foreach (explode(',', $selector) as $part) {
        $part = trim($part);
        if ($part === '' || $part === '&') {
            $out[] = $root;
        } elseif ($part[0] === '&') {
            $out[] = $root . substr($part, 1);
        } elseif ($part[0] === '>') {
            $out[] = $root . $part;
        } else {
            $out[] = $root . ' ' . $part;
        }
    }
    return $out;
}

// CSS des gaps d'un bloc (déclarés dans son config.json)
function obwp_gaps_css(string $root, array $style, array $gaps): string {
    $css = '';
    foreach ($gaps as $gap) {
        if (empty($style[$gap['name']])) continue;
        $value = obwp_style_number($style[$gap['name']]['value']) . $style[$gap['name']]['unit'];
        $selectors = obwp_gap_selectors($root, $gap['selector']);
        if ($gap['mode'] === 'flex') {
            $css .= implode(',', $selectors) . '{gap:' . $value . "}\n";
        } else {
            // Les marges propres des éléments sont remises à 0 : le gap choisi est le seul espace entre eux
            $css .= implode(',', array_map(fn($s) => $s . '>*', $selectors)) . "{margin-top:0;margin-bottom:0}\n";
            $css .= implode(',', array_map(fn($s) => $s . '>*+*', $selectors)) . '{margin-top:' . $value . "}\n";
        }
    }
    return $css;
}

// Bibliothèque de blocs, lue une fois par page (pour les "gaps" des config.json)
function obwp_style_library(): array {
    static $library = null;
    if ($library === null) $library = obwp_get_library();
    return $library;
}

// CSS d'un bloc, visant le <div id> que block.twig pose autour de chaque bloc
function obwp_block_style_css(array $block): string {
    if (empty($block['values']['style']) || empty($block['id']) || !is_string($block['id'])) return '';
    $style = obwp_sanitize_block_style($block['values']['style']);
    if (empty($style['base']) && empty($style['hover']) && empty($style['bp'])) return '';
    $style += ['base' => [], 'hover' => [], 'bp' => []];
    $root = '#' . preg_replace('/[^A-Za-z0-9_-]/', '', $block['id']);
    $hover = $style['hover'];
    $is_container = ($block['type'] ?? '') === 'container';

    $css = '';
    $declarations = [];
    $mobile = []; // sous 1250 px, un bloc « contenu » garde sa marge habituelle (92vw, style.css)
    if (!empty($style['base']['width'])) {
        $width = $style['base']['width'];
        $value = obwp_style_number($width['value']) . $width['unit'];
        // Alignement avant les marges : une marge gauche / droite réglée à la main garde la priorité
        $align = ['left' => 'margin-left:0;margin-right:auto', 'center' => 'margin-left:auto;margin-right:auto', 'right' => 'margin-left:auto;margin-right:0'];
        $declarations[] = 'max-width:' . $value;
        $declarations[] = $align[$width['align']];
        $mobile[] = $root . '.contained{max-width:min(' . $value . ',92vw)}';
    }
    $declarations = array_merge($declarations, obwp_style_declarations($style['base']));
    if (!empty($style['base']['text_align'])) $declarations[] = 'text-align:' . $style['base']['text_align'];
    // Marge interne, bordure ou largeur réglées : elles se comptent dans la largeur du bloc (sinon un conteneur
    // de 1200 px avec 120 px de marge interne de chaque côté ferait 1440 px au lieu de rapprocher son contenu)
    if (!empty($style['base']['padding']) || !empty($style['base']['border']) || !empty($style['base']['width'])) {
        $declarations[] = 'box-sizing:border-box';
    }
    if (!empty($style['base']['shadow']) && !obwp_shadow_on_bg_layer($block, $style)) {
        $declarations[] = 'box-shadow:' . obwp_style_shadow_value($style['base']['shadow']);
    }

    // Bordure en dégradé : dessinée par ::before sur la boîte de la bordure, évidée par un masque (suit l'arrondi,
    // marche sans fond). La bordure elle-même reste là, transparente, pour garder la même place.
    $hover_decl = [];
    $before_hover = [];
    $border = $style['base']['border'] ?? null;
    $hover_border = $border ? ($hover['border'] ?? null) : null;
    $has_before = $border && (!empty($border['gradient']) || !empty($hover_border['gradient']));
    if ($has_before) {
        $w = [];
        foreach (['top', 'right', 'bottom', 'left'] as $side) {
            $w[$side] = ($border[$side] ?? 0) ? obwp_style_number($border[$side]) . $border['unit'] : '0px';
        }
        $before = [
            'content:""', 'position:absolute', 'pointer-events:none', 'border-radius:inherit',
            'inset:' . implode(' ', array_map(fn($v) => 'calc(-1 * ' . $v . ')', $w)),
            'padding:' . implode(' ', $w),
            '-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0)',
            '-webkit-mask-composite:xor', 'mask-composite:exclude',
        ];
        if (!empty($border['gradient'])) {
            $before[] = 'background:' . obwp_gradient_css($border['gradient']);
            $declarations[] = 'border-color:transparent';
        } else {
            // Dégradé seulement au survol : posé ici, invisible, pour qu'il apparaisse et disparaisse en fondu
            $before[] = 'background:' . obwp_gradient_css($hover_border['gradient']);
            $before[] = 'opacity:0';
        }
        if (!$is_container) $declarations[] = 'position:relative'; // le conteneur l'est déjà (style.css)
        $css .= $root . '::before{' . implode(';', $before) . "}\n";
    }
    if ($hover_border) {
        if (isset($hover_border['color'])) {
            $hover_decl[] = 'border-color:' . obwp_style_color_css($hover_border['color']);
            if (!empty($border['gradient'])) $before_hover[] = 'opacity:0';
        } else {
            $hover_decl[] = 'border-color:transparent';
            $before_hover[] = 'opacity:1';
            if (!empty($border['gradient'])) $before_hover[] = 'background:' . obwp_gradient_css($hover_border['gradient']);
        }
    }

    // Ombre au survol (sur le calque du fond si elle est intérieure dans un conteneur à fond)
    $layer_hover = [];
    if (!empty($hover['shadow'])) {
        $value = $hover['shadow']['type'] === 'none' ? 'none' : obwp_style_shadow_value($hover['shadow']);
        if (obwp_shadow_on_bg_layer($block, $style, 'hover')) {
            $layer_hover[] = 'box-shadow:' . $value;
            if (!empty($style['base']['shadow']) && !obwp_shadow_on_bg_layer($block, $style)) $hover_decl[] = 'box-shadow:none';
        } else {
            $hover_decl[] = 'box-shadow:' . $value;
            if (obwp_shadow_on_bg_layer($block, $style)) $layer_hover[] = 'box-shadow:none';
        }
    }
    // Mouvement au survol
    $transform = [];
    if (!empty($hover['lift'])) $transform[] = 'translateY(' . (-$hover['lift']) . 'px)';
    if (!empty($hover['scale'])) $transform[] = 'scale(' . obwp_style_number($hover['scale'] / 100) . ')';
    if ($transform) $hover_decl[] = 'transform:' . implode(' ', $transform);

    $duration = obwp_hover_duration($block, $style);
    if ($duration !== null) {
        $declarations[] = 'transition:transform ' . $duration . 'ms,box-shadow ' . $duration . 'ms,border-color ' . $duration . 'ms';
        if ($has_before) $css .= $root . '::before{transition:opacity ' . $duration . "ms}\n";
    }

    if ($declarations) $css .= $root . '{' . implode(';', $declarations) . "}\n";
    if ($hover_decl) $css .= $root . ':hover{' . implode(';', $hover_decl) . "}\n";
    if ($before_hover && $has_before) $css .= $root . ':hover::before{' . implode(';', $before_hover) . "}\n";
    if ($layer_hover) $css .= $root . ':hover>.obwp-bg::before{' . implode(';', $layer_hover) . "}\n";

    // Conteneur : largeur des blocs « contenus » qu'il contient (variable lue par .contained, 1200 px par défaut).
    // Une variable plutôt qu'un sélecteur : la largeur réglée sur un bloc enfant garde la priorité.
    if (!empty($style['base']['content_width']) && ($block['type'] ?? '') === 'container') {
        $value = obwp_style_number($style['base']['content_width']['value']) . $style['base']['content_width']['unit'];
        $css .= $root . '{--obwp-content-width:' . $value . "}\n";
    }
    if ($mobile) $css .= '@media (max-width:1250px){' . implode('', $mobile) . "}\n";

    $library = obwp_style_library();
    $type = $block['type'] ?? '';
    $gaps = (isset($library[$type]) && !empty($library[$type]->gaps)) ? $library[$type]->gaps : [];
    if ($gaps) $css .= obwp_gaps_css($root, $style['base'], $gaps);
    return $css . obwp_block_breakpoints_css($root, $style, $gaps, $is_container);
}

// Le réglage $group (côté $side) est-il fait sur un des paliers existants ?
function obwp_style_set_on_breakpoint(array $style, string $group, string $side): bool {
    foreach (obwp_get_breakpoints() as $bp) {
        if (isset($style['bp'][$bp['slug']][$group][$side])) return true;
    }
    return false;
}

// Paliers d'écran (Options du thème > Breakpoints), du plus large au plus étroit : un @media chacun, après le CSS
// de base. Un palier plus étroit vient après, donc l'emporte ; une valeur non réglée reste celle de l'écran au-dessus.
function obwp_block_breakpoints_css(string $root, array $style, array $gaps, bool $is_container): string {
    $breakpoints = obwp_get_breakpoints();
    if (!$breakpoints) return '';
    $base = $style['base'] ?? [];
    $narrowest = end($breakpoints)['slug'];
    $css = '';
    foreach ($breakpoints as $bp) {
        $state = $style['bp'][$bp['slug']] ?? [];
        $declarations = [];
        $rules = '';
        $after = ''; // après le @media du palier (largeur d'un bloc « contenu » au-dessus de 1250 px)
        if (!empty($state['width'])) {
            $value = obwp_style_number($state['width']['value']) . $state['width']['unit'];
            $align = ['left' => 'margin-left:0;margin-right:auto', 'center' => 'margin-left:auto;margin-right:auto', 'right' => 'margin-left:auto;margin-right:0'];
            $declarations[] = 'max-width:' . $value;
            $declarations[] = $align[$state['width']['align']];
            // Sous 1250 px, un bloc « contenu » garde sa marge habituelle (92vw, comme la largeur de base)
            if ($bp['max'] <= 1250) {
                $rules .= $root . '.contained{max-width:min(' . $value . ',92vw)}';
            } else {
                $rules .= $root . '.contained{max-width:' . $value . '}';
                $after = '@media (max-width:1250px){' . $root . '.contained{max-width:min(' . $value . ',92vw)}}' . "\n";
            }
        }
        $declarations = array_merge($declarations, obwp_style_declarations($state));
        if (!empty($state['text_align'])) $declarations[] = 'text-align:' . $state['text_align'];
        if (!empty($state['padding']) || !empty($state['width'])) $declarations[] = 'box-sizing:border-box';
        // Garde-fou : sur le plus petit écran, une grande marge interne gauche / droite qu'aucun palier ne règle
        // ne dépasse pas 6 % de la largeur de l'écran (sinon le texte se retrouve écrasé)
        if ($bp['slug'] === $narrowest && !empty($base['padding']) && in_array($base['padding']['unit'], ['px', 'rem', 'em'], true)) {
            foreach (['left', 'right'] as $side) {
                if (empty($base['padding'][$side]) || $base['padding'][$side] <= 0 || obwp_style_set_on_breakpoint($style, 'padding', $side)) continue;
                $declarations[] = 'padding-' . $side . ':min(' . obwp_style_number($base['padding'][$side]) . $base['padding']['unit'] . ',6vw)';
            }
        }
        if (!empty($state['hide'])) $declarations[] = 'display:none!important';
        if ($declarations) $rules = $root . '{' . implode(';', $declarations) . '}' . $rules;
        if (!empty($state['content_width']) && $is_container) {
            $rules .= $root . '{--obwp-content-width:' . obwp_style_number($state['content_width']['value']) . $state['content_width']['unit'] . '}';
        }
        if ($gaps) $rules .= str_replace("\n", '', obwp_gaps_css($root, $state, $gaps));
        if ($rules) $css .= '@media (max-width:' . $bp['max'] . 'px){' . $rules . "}\n";
        $css .= $after;
    }
    return $css;
}

// ================================
//      FOND DU CONTENEUR (values.bg)
// ================================
// "bg": { "color": "#1d1d1d", "image": 1234, "size": "cover", "position": "center",
//         "overlay": "#000000", "overlay_opacity": 40, "blur": 6,
//         "pattern": { "type": "dots", "color": "#ffffff", "opacity": 15, "size": 16 } }
// Image par ID d'attachement : l'URL est retrouvée au rendu (rien à remplacer en SQL après un changement de domaine).
// Droit « Mise en page des conteneurs » (obwp_get_layout_fields()).

/**
 * Motifs de fond : dégradés CSS, sans image. {color} et {size} sont remplacés par les réglages du bloc.
 * Un thème enfant peut en ajouter avec le filtre obwp_bg_patterns.
 */
function obwp_get_bg_patterns(): array {
    $grain = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='200'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\") 0 0/{size} {size}";
    return apply_filters('obwp_bg_patterns', [
        'dots'     => ['label' => 'Points', 'css' => 'radial-gradient({color} 1px, transparent 1.5px) 0 0/{size} {size}'],
        'grid'     => ['label' => 'Grille', 'css' => 'linear-gradient({color} 1px, transparent 1px) 0 0/{size} {size}, linear-gradient(90deg, {color} 1px, transparent 1px) 0 0/{size} {size}'],
        'diagonal' => ['label' => 'Lignes diagonales', 'css' => 'repeating-linear-gradient(45deg, {color} 0 1px, transparent 1px {size})'],
        'lines'    => ['label' => 'Lignes horizontales', 'css' => 'repeating-linear-gradient(0deg, {color} 0 1px, transparent 1px {size})'],
        'grain'    => ['label' => 'Grain', 'css' => $grain],
    ]);
}

function obwp_bg_hex($value): string {
    if (!is_string($value)) return '';
    return preg_match('/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/', $value) ? strtolower($value) : '';
}

function obwp_bg_int($value, int $min, int $max): ?int {
    if (!is_numeric($value)) return null;
    return (int) max($min, min($max, round((float) $value)));
}

// Garde les clés connues, avec des valeurs de la liste ou bornées
function obwp_sanitize_block_bg($bg): array {
    if (!is_array($bg)) return [];
    $clean = [];
    if ($color = obwp_style_color($bg['color'] ?? '')) $clean['color'] = $color;
    if (!empty($bg['image']) && is_numeric($bg['image']) && (int) $bg['image'] > 0) {
        $clean['image'] = (int) $bg['image'];
        if (in_array($bg['size'] ?? '', ['cover', 'contain', 'auto'], true)) $clean['size'] = $bg['size'];
        if (in_array($bg['position'] ?? '', ['center', 'top', 'bottom', 'left', 'right'], true)) $clean['position'] = $bg['position'];
        $blur = obwp_bg_int($bg['blur'] ?? null, 0, 40);
        if ($blur) $clean['blur'] = $blur;
    }
    $opacity = obwp_bg_int($bg['overlay_opacity'] ?? null, 0, 100);
    if ($opacity) {
        $clean['overlay'] = obwp_style_color($bg['overlay'] ?? '') ?: '#000000';
        $clean['overlay_opacity'] = $opacity;
    }
    $pattern = $bg['pattern'] ?? null;
    if (is_array($pattern) && isset(obwp_get_bg_patterns()[$pattern['type'] ?? ''])) {
        $clean['pattern'] = [
            'type'    => $pattern['type'],
            'color'   => obwp_style_color($pattern['color'] ?? '') ?: '#000000',
            'opacity' => obwp_bg_int($pattern['opacity'] ?? null, 0, 100) ?? 20,
            'size'    => obwp_bg_int($pattern['size'] ?? null, 2, 400) ?? 16,
        ];
    }
    // Survol : couleur, overlay (0 = l'enlever), zoom et flou de l'image
    $hover = $bg['hover'] ?? null;
    if (is_array($hover)) {
        $h = [];
        if ($color = obwp_style_color($hover['color'] ?? '')) $h['color'] = $color;
        if (isset($hover['overlay_opacity']) && ($opacity = obwp_bg_int($hover['overlay_opacity'], 0, 100)) !== null) {
            $h['overlay_opacity'] = $opacity;
            $h['overlay'] = obwp_style_color($hover['overlay'] ?? '') ?: ($clean['overlay'] ?? '#000000');
        }
        if (!empty($clean['image'])) {
            $zoom = obwp_bg_int($hover['zoom'] ?? null, 100, 200);
            if ($zoom && $zoom !== 100) $h['zoom'] = $zoom;
            if (isset($hover['blur']) && ($blur = obwp_bg_int($hover['blur'], 0, 40)) !== null) $h['blur'] = $blur;
        }
        if ($h) $clean['hover'] = $h;
    }
    return $clean;
}

// Calque de fond à placer dans le conteneur (block.twig). Vide si le bloc n'a pas de fond.
function obwp_bg_html(array $block): string {
    $bg = obwp_sanitize_block_bg($block['values']['bg'] ?? null);
    if (!$bg) return '';
    $img = '';
    if (!empty($bg['image'])) {
        $img = wp_get_attachment_image($bg['image'], 'full', false, [
            'class'   => 'obwp-bg__img',
            'alt'     => '',
            'loading' => 'lazy',
            'sizes'   => '100vw',
        ]);
    }
    return '<div class="obwp-bg" aria-hidden="true">' . $img . '</div>';
}

// CSS du fond d'un conteneur (calque .obwp-bg posé par obwp_bg_html())
function obwp_bg_css(array $block): string {
    if (empty($block['values']['bg']) || empty($block['id']) || !is_string($block['id'])) return '';
    $bg = obwp_sanitize_block_bg($block['values']['bg']);
    if (!$bg) return '';
    $layer = '#' . preg_replace('/[^A-Za-z0-9_-]/', '', $block['id']) . '>.obwp-bg';
    $css = '';
    $style = obwp_sanitize_block_style($block['values']['style'] ?? null);

    // Arrondi + bordure : le calque est posé à l'intérieur de la bordure, son arrondi doit être l'arrondi
    // intérieur (rayon moins l'épaisseur de chaque côté), sinon le fond ne suit pas la bordure dans les coins
    $base = $style['base'] ?? [];
    if (!empty($base['radius']) && !empty($base['border'])) {
        $width = fn($side) => obwp_style_number($base['border'][$side] ?? 0) . (($base['border'][$side] ?? 0) ? $base['border']['unit'] : 'px');
        $corners = ['tl' => ['top-left', 'left', 'top'], 'tr' => ['top-right', 'right', 'top'], 'br' => ['bottom-right', 'right', 'bottom'], 'bl' => ['bottom-left', 'left', 'bottom']];
        $rules = [];
        foreach ($corners as $key => [$corner, $h, $v]) {
            if (!isset($base['radius'][$key])) continue;
            $radius = obwp_style_number($base['radius'][$key]) . $base['radius']['unit'];
            $rules[] = 'border-' . $corner . '-radius:max(0px, calc(' . $radius . ' - ' . $width($h) . ')) max(0px, calc(' . $radius . ' - ' . $width($v) . '))';
        }
        if ($rules) $css .= $layer . '{' . implode(';', $rules) . "}\n";
    }
    if (!empty($bg['color'])) {
        $css .= $layer . '{background-color:' . obwp_style_color_css($bg['color']) . "}\n";
    }
    $hover = $bg['hover'] ?? [];
    if (!empty($bg['image'])) {
        $fit = ['cover' => 'cover', 'contain' => 'contain', 'auto' => 'none'][$bg['size'] ?? 'cover'];
        $rules = ['object-fit:' . $fit, 'object-position:' . ($bg['position'] ?? 'center')];
        if (!empty($bg['blur'])) $rules[] = 'filter:blur(' . $bg['blur'] . 'px)';
        $max_blur = max($bg['blur'] ?? 0, $hover['blur'] ?? 0);
        if ($max_blur) {
            // Image un peu plus grande que le calque : pas de bords pâles avec le flou (au survol aussi)
            $edge = $max_blur * 2;
            $rules[] = 'inset:-' . $edge . 'px';
            $rules[] = 'width:calc(100% + ' . ($edge * 2) . 'px)';
            $rules[] = 'height:calc(100% + ' . ($edge * 2) . 'px)';
        }
        $css .= $layer . '>.obwp-bg__img{' . implode(';', $rules) . "}\n";
    }
    // Overlay (opacité dans la couleur) et ombre intérieure du conteneur, sur le même calque
    $before = [];
    if (!empty($bg['overlay_opacity'])) {
        $before[] = 'background:' . obwp_style_color_alpha($bg['overlay'], $bg['overlay_opacity']);
    }
    if (obwp_shadow_on_bg_layer($block, $style)) {
        $before[] = 'box-shadow:' . obwp_style_shadow_value($style['base']['shadow']);
    }
    if ($before) $css .= $layer . '::before{' . implode(';', $before) . "}\n";
    if (!empty($bg['pattern'])) {
        $pattern = $bg['pattern'];
        $def = obwp_get_bg_patterns()[$pattern['type']];
        $background = strtr((string) $def['css'], ['{color}' => obwp_style_color_css($pattern['color']), '{size}' => $pattern['size'] . 'px']);
        $css .= $layer . '::after{background:' . str_replace(['{', '}', '<'], '', $background) . ';opacity:' . obwp_style_number($pattern['opacity'] / 100) . "}\n";
    }

    // Survol (#id:hover>.obwp-bg…) et transitions
    $hover_layer = '#' . preg_replace('/[^A-Za-z0-9_-]/', '', $block['id']) . ':hover>.obwp-bg';
    if (!empty($hover['color'])) {
        $css .= $hover_layer . '{background-color:' . obwp_style_color_css($hover['color']) . "}\n";
    }
    if (isset($hover['overlay_opacity'])) {
        $css .= $hover_layer . '::before{background:' . obwp_style_color_alpha($hover['overlay'], $hover['overlay_opacity']) . "}\n";
    }
    $img_hover = [];
    if (!empty($hover['zoom'])) $img_hover[] = 'transform:scale(' . obwp_style_number($hover['zoom'] / 100) . ')';
    if (isset($hover['blur'])) $img_hover[] = 'filter:' . ($hover['blur'] ? 'blur(' . $hover['blur'] . 'px)' : 'none');
    if ($img_hover) $css .= $hover_layer . '>.obwp-bg__img{' . implode(';', $img_hover) . "}\n";
    $duration = obwp_hover_duration($block, $style);
    if ($duration !== null) {
        $d = $duration . 'ms';
        $css .= $layer . '{transition:background-color ' . $d . '}' . $layer . '::before{transition:background ' . $d . ',box-shadow ' . $d . '}'
            . $layer . '>.obwp-bg__img{transition:transform ' . $d . ',filter ' . $d . "}\n";
    }
    return $css;
}


// ================================
//      ALIGNEMENT DES BLOCS D'UN CONTENEUR (values.align)
// ================================
// "align": { "h": "center", "v": "end" } : start / center / end, chaque axe facultatif (vide = thème).
// Droit « Mise en page des conteneurs » (obwp_get_layout_fields()). Suit la disposition : en colonne (verticale),
// l'horizontal est align-items et le vertical justify-content ; côte à côte (horizontale), l'inverse.
// Paliers d'écran : "bp": { "mobile": { "h": "center", "dir": "column" } } (dir = sens des blocs, row / column ;
// clé absente = écran au-dessus). Identifiants gardés même si le palier a été supprimé (non appliqués).
function obwp_sanitize_container_align($align): array {
    if (!is_array($align)) return [];
    $clean = [];
    foreach (['h', 'v'] as $axis) {
        if (in_array($align[$axis] ?? '', ['start', 'center', 'end'], true)) $clean[$axis] = $align[$axis];
    }
    if (!empty($align['bp']) && is_array($align['bp'])) {
        foreach (array_slice($align['bp'], 0, 20, true) as $slug => $state) {
            if (!obwp_is_breakpoint_slug($slug) || !is_array($state)) continue;
            $out = [];
            foreach (['h', 'v'] as $axis) {
                if (in_array($state[$axis] ?? '', ['start', 'center', 'end'], true)) $out[$axis] = $state[$axis];
            }
            if (in_array($state['dir'] ?? '', ['row', 'column'], true)) $out['dir'] = $state['dir'];
            if ($out) $clean['bp'][$slug] = $out;
        }
    }
    return $clean;
}

function obwp_container_align_css(array $block): string {
    if (empty($block['id']) || !is_string($block['id'])) return '';
    $align = obwp_sanitize_container_align($block['values']['align'] ?? null);
    if (!$align) return '';
    $root = '#' . preg_replace('/[^A-Za-z0-9_-]/', '', $block['id']);
    $flex = ['start' => 'flex-start', 'center' => 'center', 'end' => 'flex-end'];
    $rules = function (array $align, bool $row) use ($flex) {
        $out = [];
        if (isset($align['h'])) $out[] = ($row ? 'justify-content:' : 'align-items:') . $flex[$align['h']];
        if (isset($align['v'])) $out[] = ($row ? 'align-items:' : 'justify-content:') . $flex[$align['v']];
        return $out;
    };
    $row = ($block['values']['layout'] ?? '') === 'horizontal';
    $base = array_intersect_key($align, ['h' => 1, 'v' => 1]);
    $css = '';
    if ($base) {
        $css .= $root . '{' . implode(';', $rules($base, $row)) . "}\n";
        if ($row) {
            // Côte à côte, les blocs prennent chacun une part égale avec margin:auto (style.css), ce qui annulerait
            // l'alignement : on retire ces marges, et la part égale si un alignement horizontal est choisi.
            // :where() garde la priorité aux réglages propres de chaque bloc.
            $children = ['margin-top:0', 'margin-bottom:0'];
            if (isset($base['h'])) array_push($children, 'margin-left:0', 'margin-right:0', 'flex:0 1 auto');
            $css .= $root . '>:where(.block, .container){' . implode(';', $children) . "}\n";
            // Sous le palier Tablette, les blocs passent en colonne (obwp_column_breakpoint()) : les axes s'inversent
            $css .= '@media (max-width:' . obwp_column_breakpoint() . 'px){' . $root . '{' . implode(';', $rules($base, false)) . "}}\n";
        }
    }

    // Paliers d'écran, du plus large au plus étroit : alignement et sens hérités de l'écran au-dessus
    $current = $base;
    $dir = null; // sens choisi sur un palier plus large
    $column_max = obwp_column_breakpoint();
    foreach (obwp_get_breakpoints() as $bp) {
        $state = $align['bp'][$bp['slug']] ?? [];
        $current = array_merge($current, array_intersect_key($state, ['h' => 1, 'v' => 1]));
        if (isset($state['dir'])) $dir = $state['dir'];
        if (!$state) continue;
        // Sens à cet écran : choisi, sinon celui du thème (horizontal passe en colonne sous le palier Tablette)
        $in_row = $dir ? $dir === 'row' : ($row && $bp['max'] > $column_max);
        $declarations = $rules($current, $in_row);
        $children = [];
        if (isset($state['dir'])) {
            array_unshift($declarations, 'flex-direction:' . $state['dir']);
            // En ligne : une part égale par bloc, comme la disposition horizontale (style.css)
            if ($state['dir'] === 'row') array_push($children, 'flex:1 1 0', 'min-width:0');
        }
        if ($in_row && $current) {
            array_push($children, 'margin-top:0', 'margin-bottom:0');
            if (isset($current['h'])) array_push($children, 'margin-left:0', 'margin-right:0', 'flex:0 1 auto');
        }
        $out = $declarations ? $root . '{' . implode(';', $declarations) . '}' : '';
        if ($children) $out .= $root . '>:where(.block, .container){' . implode(';', $children) . '}';
        if ($out) $css .= '@media (max-width:' . $bp['max'] . 'px){' . $out . "}\n";
    }
    return $css;
}
