<?php
/**
 * Couleurs du thème (Options du thème > Couleurs).
 *
 * Source : les variables de couleur du :root du style.css du thème enfant (lues ici, en lecture seule).
 * L'option `obwp_colors` ajoute par-dessus : un nom lisible, « proposée ou non dans le builder », une valeur
 * ajustée (réinjectée en :root sur le site, après le CSS enfant) et des couleurs ajoutées.
 * Le slug est le nom de la variable sans « -- » : un bloc enregistre "@accented", rendu en var(--accented).
 * Les couleurs arrivent dans obwp_get_theme_colors() par le filtre obwp_theme_colors (block-style.php).
 * Opacité : les valeurs de l'onglet sont en "#rrggbb" ou "#rrggbbaa" ; l'aperçu (preview) reste en "#rrggbb".
 */

// "#rrggbb" + opacité 0-100 -> "#rrggbb" (opaque) ou "#rrggbbaa"
function obwp_color_hexa(string $hex6, int $alpha): string {
    $alpha = max(0, min(100, $alpha));
    return $alpha >= 100 ? $hex6 : $hex6 . sprintf('%02x', (int) round($alpha * 2.55));
}

// "#rgb", "#rrggbb" ou "#rrggbbaa" -> ['#rrggbb', opacité 0-100], ou null
function obwp_color_split_hexa($value): ?array {
    if (!is_string($value) || !preg_match('/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i', trim($value), $m)) return null;
    $hex = strtolower($m[1]);
    if (strlen($hex) === 3) $hex = preg_replace('/(.)/', '$1$1', $hex);
    $alpha = strlen($hex) === 8 ? (int) round(hexdec(substr($hex, 6)) / 2.55) : 100;
    return ['#' . substr($hex, 0, 6), $alpha];
}

// Valeur CSS d'une couleur -> ['hex' => '#rrggbb', 'alpha' => 0-100], ou null si ce n'est pas une couleur lisible.
// $vars : autres variables du :root, pour résoudre var(--x).
function obwp_css_color_parse(string $value, array $vars = [], int $depth = 0): ?array {
    $value = strtolower(trim($value));
    $alpha = function ($a) {
        if ($a === null || $a === '') return 100;
        $n = str_ends_with($a, '%') ? (float) $a : (float) $a * 100;
        return (int) max(0, min(100, round($n)));
    };
    if (preg_match('/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/', $value, $m)) {
        $hex = $m[1];
        if (strlen($hex) <= 4) $hex = preg_replace('/(.)/', '$1$1', $hex);
        return ['hex' => '#' . substr($hex, 0, 6), 'alpha' => strlen($hex) === 8 ? (int) round(hexdec(substr($hex, 6)) / 2.55) : 100];
    }
    if (preg_match('/^rgba?\(\s*([\d.]+%?)[\s,]+([\d.]+%?)[\s,]+([\d.]+%?)\s*(?:[,\/]\s*([\d.]+%?)\s*)?\)$/', $value, $m)) {
        $rgb = array_map(function ($c) {
            $n = str_ends_with($c, '%') ? (float) $c * 2.55 : (float) $c;
            return (int) max(0, min(255, round($n)));
        }, [$m[1], $m[2], $m[3]]);
        return ['hex' => vsprintf('#%02x%02x%02x', $rgb), 'alpha' => $alpha($m[4] ?? null)];
    }
    if (preg_match('/^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*(?:[,\/]\s*([\d.]+%?)\s*)?\)$/', $value, $m)) {
        $h = fmod((float) $m[1], 360) / 360;
        $s = min(100, (float) $m[2]) / 100;
        $l = min(100, (float) $m[3]) / 100;
        $q = $l < 0.5 ? $l * (1 + $s) : $l + $s - $l * $s;
        $p = 2 * $l - $q;
        $channel = function ($t) use ($p, $q) {
            if ($t < 0) $t += 1;
            if ($t > 1) $t -= 1;
            if ($t < 1 / 6) return $p + ($q - $p) * 6 * $t;
            if ($t < 1 / 2) return $q;
            if ($t < 2 / 3) return $p + ($q - $p) * (2 / 3 - $t) * 6;
            return $p;
        };
        $hex = vsprintf('#%02x%02x%02x', array_map(fn($t) => (int) round($channel($t) * 255), [$h + 1 / 3, $h, $h - 1 / 3]));
        return ['hex' => $hex, 'alpha' => $alpha($m[4] ?? null)];
    }
    if ($depth < 5 && preg_match('/^var\(\s*--([a-z0-9_-]+)\s*\)$/', $value, $m) && isset($vars[$m[1]])) {
        return obwp_css_color_parse($vars[$m[1]], $vars, $depth + 1);
    }
    return null;
}

/**
 * Variables de couleur du :root du style.css du thème enfant :
 * [slug => ['css' => valeur écrite, 'preview' => '#rrggbb', 'alpha' => 0-100]].
 * Les commentaires sont ignorés, ainsi que tout ce qui n'est pas une couleur (tailles, breakpoints, dégradés).
 * Résultat gardé en transient, recalculé quand le fichier change.
 */
function obwp_get_css_root_colors(): array {
    static $cache = null;
    if ($cache !== null) return $cache;

    $file = get_stylesheet_directory() . '/style.css';
    $mtime = is_readable($file) ? filemtime($file) : 0;
    if (!$mtime) return $cache = [];

    $key = md5($file . '|' . $mtime . '|2'); // |2 : format avec alpha
    $stored = get_transient('obwp_css_root_colors');
    if (is_array($stored) && ($stored['key'] ?? '') === $key && is_array($stored['colors'] ?? null)) {
        return $cache = $stored['colors'];
    }

    $css = preg_replace('#/\*.*?\*/#s', '', (string) file_get_contents($file));
    $vars = [];
    preg_match_all('/:root\s*\{([^{}]*)\}/', $css, $blocks);
    foreach ($blocks[1] as $body) {
        preg_match_all('/--([A-Za-z0-9_-]+)\s*:\s*([^;]+)/', $body, $decls, PREG_SET_ORDER);
        foreach ($decls as $decl) {
            if (!isset($vars[$decl[1]])) $vars[$decl[1]] = trim($decl[2]); // la première déclaration gagne
        }
    }

    $colors = [];
    foreach ($vars as $name => $value) {
        // Le slug doit pouvoir s'écrire "@slug" dans le JSON (minuscules) : une variable en majuscules est ignorée
        if (!preg_match('/^[a-z0-9_-]{1,40}$/', $name)) continue;
        if ($parsed = obwp_css_color_parse($value, $vars)) {
            $colors[$name] = ['css' => $value, 'preview' => $parsed['hex'], 'alpha' => $parsed['alpha']];
        }
    }

    set_transient('obwp_css_root_colors', ['key' => $key, 'colors' => $colors]);
    return $cache = $colors;
}

// "surface-base" -> "Surface base"
function obwp_color_default_label(string $slug): string {
    return ucfirst(trim(str_replace(['-', '_'], ' ', $slug)));
}

/**
 * Palette complète, dans l'ordre : couleurs du CSS enfant, puis couleurs ajoutées dans l'onglet.
 * [slug => ['label', 'css' (valeur du CSS ou ''), 'css_preview' / 'css_alpha' (couleur du CSS, ou '' / 100),
 *           'value' (valeur ajustée "#rrggbb(aa)" ou ''), 'preview' / 'alpha' (couleur affichée, "#rrggbb" + opacité),
 *           'hidden' (non proposée dans le builder), 'custom' (ajoutée dans l'onglet)]]
 */
function obwp_get_color_palette(): array {
    $saved = get_option('obwp_colors', []);
    $saved = is_array($saved['colors'] ?? null) ? $saved['colors'] : [];
    $palette = [];

    foreach (obwp_get_css_root_colors() as $slug => $color) {
        $s = is_array($saved[$slug] ?? null) ? $saved[$slug] : [];
        $split = obwp_color_split_hexa($s['value'] ?? '');
        $palette[$slug] = [
            'label'       => ($s['label'] ?? '') !== '' ? $s['label'] : obwp_color_default_label($slug),
            'css'         => $color['css'],
            'css_preview' => $color['preview'],
            'css_alpha'   => $color['alpha'] ?? 100,
            'value'       => $split ? obwp_color_hexa($split[0], $split[1]) : '',
            'preview'     => $split ? $split[0] : $color['preview'],
            'alpha'       => $split ? $split[1] : ($color['alpha'] ?? 100),
            'hidden'      => !empty($s['hidden']),
            'custom'      => false,
        ];
    }

    foreach ($saved as $slug => $s) {
        if (isset($palette[$slug]) || !is_array($s) || empty($s['custom'])) continue;
        $split = obwp_color_split_hexa($s['value'] ?? '');
        if (!$split) continue;
        $palette[$slug] = [
            'label'       => ($s['label'] ?? '') !== '' ? $s['label'] : obwp_color_default_label($slug),
            'css'         => '',
            'css_preview' => '',
            'css_alpha'   => 100,
            'value'       => obwp_color_hexa($split[0], $split[1]),
            'preview'     => $split[0],
            'alpha'       => $split[1],
            'hidden'      => !empty($s['hidden']),
            'custom'      => true,
        ];
    }

    return $palette;
}

// Palette -> couleurs du thème du builder (priorité 5 : un enfant peut encore compléter avec le même filtre)
add_filter('obwp_theme_colors', function ($colors) {
    foreach (obwp_get_color_palette() as $slug => $color) {
        $colors[$slug] = [
            'label'   => $color['label'],
            'value'   => 'var(--' . $slug . ')',
            'preview' => $color['preview'],
            'hidden'  => $color['hidden'],
        ];
    }
    return $colors;
}, 5);

// Couleurs ajustées ou ajoutées : réinjectées en :root après le CSS enfant (les feuilles sont imprimées plus tôt dans wp_head)
add_action('wp_head', function () {
    $declarations = '';
    foreach (obwp_get_color_palette() as $slug => $color) {
        if ($color['value']) $declarations .= '--' . $slug . ':' . $color['value'] . ';';
    }
    if ($declarations) echo '<style id="obwp-theme-colors">:root{' . $declarations . "}</style>\n";
}, 100);

add_action('admin_init', function () {
    register_setting('obwp_colors_group', 'obwp_colors', [
        'sanitize_callback' => function ($input) {
            $css_colors = obwp_get_css_root_colors();
            $clean = [];
            // Lignes du formulaire (slug, label, value "#rrggbb", alpha 0-100, enabled). WordPress peut repasser une valeur
            // déjà nettoyée (première sauvegarde : add_option() la nettoie à nouveau) : slug en clé, value "#rrggbbaa"
            // et hidden, acceptés aussi.
            foreach ((array) ($input['colors'] ?? []) as $key => $row) {
                if (!is_array($row)) continue;
                $slug = strtolower(ltrim(trim((string) ($row['slug'] ?? $key)), '-'));
                if (!preg_match('/^[a-z0-9_-]{1,40}$/', $slug)) {
                    if ($slug !== '') add_settings_error('obwp_colors', 'obwp_colors_slug', 'Couleur ignorée, nom de variable invalide : ' . esc_html($slug) . ' (lettres minuscules, chiffres, - et _).');
                    continue;
                }
                $split = obwp_color_split_hexa($row['value'] ?? '');
                $value = '';
                if ($split) {
                    $alpha = isset($row['alpha']) && is_numeric($row['alpha']) ? (int) round((float) $row['alpha']) : $split[1];
                    $value = obwp_color_hexa($split[0], $alpha);
                }
                $in_css = isset($css_colors[$slug]);
                // Couleur du CSS : la valeur n'est gardée que si elle diffère de celle du CSS
                if ($in_css && $value === obwp_color_hexa($css_colors[$slug]['preview'], $css_colors[$slug]['alpha'] ?? 100)) $value = '';
                if (!$in_css && !$value) continue;
                $clean[$slug] = [
                    'label'  => sanitize_text_field($row['label'] ?? ''),
                    'value'  => $value,
                    'hidden' => array_key_exists('hidden', $row) ? !empty($row['hidden']) : empty($row['enabled']),
                    'custom' => !$in_css,
                ];
            }
            return ['colors' => $clean];
        },
    ]);
});
