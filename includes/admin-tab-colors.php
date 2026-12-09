<?php
// Onglet « Couleurs » de l'écran OBWP : palette du thème proposée dans le builder (onglet Style des blocs, TinyMCE).
// Les couleurs viennent du :root du style.css enfant ; l'option obwp_colors garde noms, choix, ajustements et ajouts
// (includes/theme-colors.php).
$palette = obwp_get_color_palette();
$css_file_label = basename(get_stylesheet_directory()) . '/style.css';
$i = 0;
?>

<?php settings_errors(); ?>

<form method="post" action="options.php">
    <?php settings_fields('obwp_colors_group'); ?>

    <div class="obwp-option-section obwp-colors">
        <h2>🎨 Couleurs du thème</h2>
        <p class="description">
            Les couleurs sont lues dans le <code>:root</code> de <code><?= esc_html($css_file_label) ?></code> (variables dont la valeur est une couleur).
            Elles sont proposées dans les réglages de couleur des blocs et dans la palette des textes.
            Un bloc garde le lien vers la couleur : si tu la modifies ici ou dans le CSS, tous les blocs qui l'utilisent suivent.
        </p>

        <table class="widefat obwp-colors-table">
            <thead>
                <tr>
                    <th>Couleur</th>
                    <th>Nom</th>
                    <th>Variable</th>
                    <th>Valeur du CSS</th>
                    <th class="obwp-colors-center">Proposée</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($palette as $slug => $color) : $i++; $name = 'obwp_colors[colors][' . $i . ']'; ?>
                    <tr<?= $color['value'] && !$color['custom'] ? ' class="is-adjusted"' : '' ?>>
                        <td>
                            <input type="hidden" name="<?= esc_attr($name) ?>[slug]" value="<?= esc_attr($slug) ?>">
                            <span class="obwp-colors-pick">
                                <input type="color" name="<?= esc_attr($name) ?>[value]" value="<?= esc_attr($color['preview']) ?>"
                                       data-css="<?= esc_attr($color['css_preview']) ?>" aria-label="<?= esc_attr('Couleur : ' . $color['label']) ?>">
                                <input type="range" name="<?= esc_attr($name) ?>[alpha]" min="0" max="100" value="<?= (int) $color['alpha'] ?>"
                                       data-css="<?= (int) $color['css_alpha'] ?>" aria-label="<?= esc_attr('Opacité : ' . $color['label']) ?>">
                                <output><?= (int) $color['alpha'] ?> %</output>
                                <span class="obwp-colors-chip obwp-colors-live" style="--c:<?= esc_attr(obwp_color_hexa($color['preview'], (int) $color['alpha'])) ?>"></span>
                            </span>
                        </td>
                        <td><input type="text" name="<?= esc_attr($name) ?>[label]" value="<?= esc_attr($color['label']) ?>" placeholder="<?= esc_attr(obwp_color_default_label($slug)) ?>"></td>
                        <td><code>--<?= esc_html($slug) ?></code></td>
                        <td>
                            <?php if ($color['custom']) : ?>
                                <span class="obwp-colors-desc">Ajoutée ici</span>
                            <?php else : ?>
                                <span class="obwp-colors-css"><span class="obwp-colors-chip" style="--c:<?= esc_attr(obwp_color_hexa($color['css_preview'], (int) $color['css_alpha'])) ?>"></span><code><?= esc_html($color['css']) ?></code></span>
                            <?php endif; ?>
                        </td>
                        <td class="obwp-colors-center"><input type="checkbox" name="<?= esc_attr($name) ?>[enabled]" value="1" <?php checked(!$color['hidden']); ?> aria-label="<?= esc_attr('Proposer ' . $color['label'] . ' dans le builder') ?>"></td>
                        <td>
                            <?php if ($color['custom']) : ?>
                                <button type="button" class="button-link obwp-colors-remove">Supprimer</button>
                            <?php else : ?>
                                <button type="button" class="button-link obwp-colors-reset">Rétablir</button>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
                <?php if (!$palette) : ?>
                    <tr class="obwp-colors-empty"><td colspan="6">Aucune variable de couleur trouvée dans le <code>:root</code> de <code><?= esc_html($css_file_label) ?></code>.</td></tr>
                <?php endif; ?>
            </tbody>
        </table>

        <p><button type="button" class="button obwp-colors-add">+ Ajouter une couleur</button></p>

        <p class="description">
            « Rétablir » remet la valeur du CSS ; une couleur modifiée ici remplace celle du CSS sur tout le site.
            Le curseur règle l'opacité (enregistrée en <code>#rrggbbaa</code>).
            Une couleur décochée n'est plus proposée, mais les blocs qui l'utilisent déjà la gardent.
            Supprimer une couleur (ou la retirer du CSS) la retire aussi des blocs qui l'utilisent.
            <br>Dans les textes, la couleur est écrite telle quelle : un texte déjà coloré ne suit pas un changement de couleur.
        </p>
    </div>

    <?php submit_button('Enregistrer'); ?>
</form>

<template id="obwp-colors-row">
    <tr class="is-new">
        <td>
            <span class="obwp-colors-pick">
                <input type="color" data-name="value" value="#000000" aria-label="Couleur">
                <input type="range" data-name="alpha" min="0" max="100" value="100" aria-label="Opacité">
                <output>100 %</output>
                <span class="obwp-colors-chip obwp-colors-live" style="--c:#000000"></span>
            </span>
        </td>
        <td><input type="text" data-name="label" placeholder="Nom"></td>
        <td><input type="text" data-name="slug" placeholder="ma-couleur" pattern="-{0,2}[a-z0-9_\-]{1,40}" title="Nom de la variable CSS : lettres minuscules, chiffres, - et _" required></td>
        <td><span class="obwp-colors-desc">Ajoutée ici</span></td>
        <td class="obwp-colors-center"><input type="checkbox" data-name="enabled" value="1" checked aria-label="Proposer dans le builder"></td>
        <td><button type="button" class="button-link obwp-colors-remove">Supprimer</button></td>
    </tr>
</template>

<script>
(function () {
    const table = document.querySelector('.obwp-colors-table');
    const tbody = table.querySelector('tbody');

    // Aperçu avec opacité, et ligne « modifiée » quand la couleur ou l'opacité diffère du CSS
    const sync = row => {
        const color = row.querySelector('input[type="color"]');
        const alpha = row.querySelector('input[type="range"]');
        const a = Math.round(alpha.value * 2.55);
        row.querySelector('output').textContent = alpha.value + ' %';
        row.querySelector('.obwp-colors-live').style.setProperty('--c', color.value + (a < 255 ? a.toString(16).padStart(2, '0') : ''));
        if (color.dataset.css) {
            row.classList.toggle('is-adjusted', color.value.toLowerCase() !== color.dataset.css.toLowerCase() || alpha.value !== alpha.dataset.css);
        }
    };
    table.addEventListener('input', e => { if (e.target.type === 'color' || e.target.type === 'range') sync(e.target.closest('tr')); });

    table.addEventListener('click', e => {
        const row = e.target.closest('tr');
        if (e.target.classList.contains('obwp-colors-reset')) {
            row.querySelectorAll('input[data-css]').forEach(input => { input.value = input.dataset.css; });
            sync(row);
        } else if (e.target.classList.contains('obwp-colors-remove')) {
            row.remove();
        }
    });

    let index = Date.now();
    document.querySelector('.obwp-colors-add').addEventListener('click', () => {
        const row = document.getElementById('obwp-colors-row').content.firstElementChild.cloneNode(true);
        index++;
        row.querySelectorAll('[data-name]').forEach(el => { el.name = 'obwp_colors[colors][' + index + '][' + el.dataset.name + ']'; });
        tbody.querySelector('.obwp-colors-empty')?.remove();
        tbody.appendChild(row);
        row.querySelector('[data-name="slug"]').focus();
    });
})();
</script>

<style>
.obwp-colors { background:#fff; border:1px solid #e5e7eb; border-radius:6px; padding:1.25rem 1.5rem; max-width:1000px; }
.obwp-colors h2 { margin-top:0; font-size:1rem; }
.obwp-colors-table { margin:1rem 0; }
.obwp-colors-table th, .obwp-colors-table td { vertical-align: middle; }
.obwp-colors-table input[type="color"] { width:44px; height:32px; padding:2px; cursor:pointer; }
.obwp-colors-table input[type="text"] { width:100%; max-width:220px; }
.obwp-colors-center { text-align:center !important; width:90px; }
.obwp-colors-css { display:inline-flex; align-items:center; gap:6px; }
.obwp-colors-pick { display:inline-flex; align-items:center; gap:6px; white-space:nowrap; }
.obwp-colors-pick input[type="range"] { width:90px; }
.obwp-colors-pick output { min-width:3.2em; font-size:12px; text-align:right; }
/* Aperçu avec opacité : la couleur (--c) sur un damier */
.obwp-colors-chip { display:inline-block; width:16px; height:16px; border-radius:3px; border:1px solid rgba(0,0,0,.2);
    background: linear-gradient(var(--c), var(--c)), repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0 / 8px 8px; }
.obwp-colors-live { width:24px; height:24px; }
.obwp-colors-desc { color:#646970; font-size:12px; }
.obwp-colors-reset { visibility:hidden; }
.obwp-colors-table tr.is-adjusted .obwp-colors-reset { visibility:visible; }
.obwp-colors-table tr.is-adjusted td:first-child { box-shadow: inset 3px 0 0 #2271b1; }
</style>
