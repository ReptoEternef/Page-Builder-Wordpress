<?php
/**
 * Paliers d'écran (Options du thème > Breakpoints) pour les réglages responsive de l'onglet Style.
 *
 * Un palier = { slug, label, icon, max } : il s'applique sous sa largeur max (en px), via un @media (max-width).
 * « Ordi » (style.base) = tous les écrans. Les paliers sont triés du plus large au plus étroit, et chacun hérite
 * de l'écran au-dessus (cascade CSS : un @media par palier, dans cet ordre).
 *
 * Stockage dans les blocs, par identifiant : values.style.bp.<slug> (espacements, largeur, texte, gaps, masquer)
 * et values.align.bp.<slug> (alignement et sens des blocs du conteneur). L'identifiant est fixé à la création :
 * renommer un palier ne touche pas aux blocs. Un palier supprimé garde ses valeurs dans le JSON sans les appliquer.
 *
 * Option obwp_breakpoints : { "breakpoints": [ ... ] } (absente = paliers par défaut, liste vide = aucun palier).
 * Un thème enfant peut changer la liste avec le filtre obwp_breakpoints.
 */

function obwp_default_breakpoints(): array {
    return [
        ['slug' => 'tablet', 'label' => 'Tablette', 'icon' => 'tablet', 'max' => 1050],
        ['slug' => 'mobile', 'label' => 'Mobile', 'icon' => 'smartphone', 'max' => 768],
    ];
}

// Icônes proposées (dashicons sans « dashicons- »)
function obwp_breakpoint_icons(): array {
    return ['desktop' => 'Grand écran', 'laptop' => 'Portable', 'tablet' => 'Tablette', 'smartphone' => 'Mobile'];
}

function obwp_max_breakpoints(): int {
    return 6;
}

// Identifiant valable (aussi pour les valeurs gardées d'un palier supprimé)
function obwp_is_breakpoint_slug($slug): bool {
    return is_string($slug) && preg_match('/^[a-z0-9_-]{1,30}$/', $slug) && !in_array($slug, ['base', 'hover', 'bp'], true);
}

// Liste nettoyée : identifiants uniques, largeur bornée, triée du plus large au plus étroit, 6 paliers au plus
function obwp_sanitize_breakpoints($list): array {
    $out = [];
    foreach ((array) $list as $bp) {
        if (!is_array($bp) || !obwp_is_breakpoint_slug($bp['slug'] ?? null) || isset($out[$bp['slug']])) continue;
        if (!is_numeric($bp['max'] ?? null)) continue;
        $label = trim(sanitize_text_field((string) ($bp['label'] ?? '')));
        $out[$bp['slug']] = [
            'slug'  => $bp['slug'],
            'label' => $label !== '' ? $label : $bp['slug'],
            'icon'  => isset(obwp_breakpoint_icons()[$bp['icon'] ?? '']) ? $bp['icon'] : 'desktop',
            'max'   => (int) max(200, min(5000, round((float) $bp['max']))),
        ];
    }
    $out = array_values($out);
    usort($out, fn($a, $b) => $b['max'] <=> $a['max']);
    return array_slice($out, 0, obwp_max_breakpoints());
}

function obwp_get_breakpoints(): array {
    $saved = get_option('obwp_breakpoints', null);
    $list = (is_array($saved) && isset($saved['breakpoints'])) ? $saved['breakpoints'] : obwp_default_breakpoints();
    return obwp_sanitize_breakpoints(apply_filters('obwp_breakpoints', $list));
}

// Largeur (px) sous laquelle les conteneurs horizontaux passent en colonne : celle du palier « tablet »
// (identifiant fixe : le renommer garde le lien), 1050 px s'il a été supprimé.
function obwp_column_breakpoint(): int {
    foreach (obwp_get_breakpoints() as $bp) {
        if ($bp['slug'] === 'tablet') return $bp['max'];
    }
    return 1050;
}

add_action('admin_init', function () {
    register_setting('obwp_breakpoints_group', 'obwp_breakpoints', [
        'sanitize_callback' => function ($input) {
            // Lignes du formulaire (slug vide = nouveau palier : identifiant tiré du nom). WordPress peut repasser
            // une valeur déjà nettoyée (première sauvegarde : add_option() la nettoie à nouveau) : clé "breakpoints".
            $rows = is_array($input) ? ($input['rows'] ?? $input['breakpoints'] ?? []) : [];
            $taken = [];
            $list = [];
            foreach ((array) $rows as $row) {
                if (!is_array($row)) continue;
                $slug = (string) ($row['slug'] ?? '');
                if (!obwp_is_breakpoint_slug($slug)) {
                    $base = substr(trim(preg_replace('/[^a-z0-9_-]+/', '-', remove_accents(strtolower((string) ($row['label'] ?? '')))), '-'), 0, 24);
                    if (!obwp_is_breakpoint_slug($base)) $base = 'ecran';
                    $slug = $base;
                    for ($n = 2; isset($taken[$slug]); $n++) $slug = $base . '-' . $n;
                }
                if (isset($taken[$slug])) continue;
                $taken[$slug] = true;
                $list[] = ['slug' => $slug] + $row;
            }
            $clean = obwp_sanitize_breakpoints($list);
            if (count($list) > count($clean)) {
                add_settings_error('obwp_breakpoints', 'obwp_breakpoints_count', 'Certains paliers ont été ignorés (largeur manquante, ou plus de ' . obwp_max_breakpoints() . ' paliers).', 'warning');
            }
            return ['breakpoints' => $clean];
        },
    ]);
});
