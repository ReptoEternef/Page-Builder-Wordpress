<?php
// Onglet « Breakpoints » de l'écran OBWP : paliers d'écran des réglages responsive (onglet Style des blocs).
// Stockage et nettoyage : includes/breakpoints.php.
$breakpoints = obwp_get_breakpoints();
$icons = obwp_breakpoint_icons();
$max = obwp_max_breakpoints();
$filtered = has_filter('obwp_breakpoints');
?>

<?php settings_errors(); ?>

<form method="post" action="options.php">
    <?php settings_fields('obwp_breakpoints_group'); ?>

    <div class="obwp-option-section obwp-breakpoints">
        <h2>📱 Breakpoints</h2>
        <p class="description">
            Paliers d'écran proposés en haut de l'onglet Style des blocs. « Ordi » règle tous les écrans ; chaque palier
            s'applique sous sa largeur max et reprend les valeurs de l'écran au-dessus tant qu'on ne les change pas.
            Les espacements, la largeur, l'alignement, les gaps, le sens des blocs d'un conteneur et « Masquer » sont réglables par palier.
        </p>
        <?php if ($filtered) : ?>
            <p class="description"><strong>Le thème enfant modifie cette liste (filtre <code>obwp_breakpoints</code>) : le résultat affiché peut différer de ce que tu enregistres.</strong></p>
        <?php endif; ?>

        <table class="widefat obwp-bp-table">
            <thead>
                <tr>
                    <th>Icône</th>
                    <th>Nom</th>
                    <th>Largeur max</th>
                    <th>Identifiant</th>
                    <th></th>
                </tr>
            </thead>
            <tbody>
                <?php foreach ($breakpoints as $i => $bp) : $name = 'obwp_breakpoints[rows][' . $i . ']'; ?>
                    <tr>
                        <td>
                            <span class="obwp-bp-icon dashicons dashicons-<?= esc_attr($bp['icon']) ?>"></span>
                            <select name="<?= esc_attr($name) ?>[icon]">
                                <?php foreach ($icons as $icon => $label) : ?>
                                    <option value="<?= esc_attr($icon) ?>" <?php selected($bp['icon'], $icon); ?>><?= esc_html($label) ?></option>
                                <?php endforeach; ?>
                            </select>
                        </td>
                        <td><input type="text" name="<?= esc_attr($name) ?>[label]" value="<?= esc_attr($bp['label']) ?>" required></td>
                        <td><input type="number" name="<?= esc_attr($name) ?>[max]" value="<?= (int) $bp['max'] ?>" min="200" max="5000" step="1" required> px</td>
                        <td><input type="hidden" name="<?= esc_attr($name) ?>[slug]" value="<?= esc_attr($bp['slug']) ?>"><code><?= esc_html($bp['slug']) ?></code></td>
                        <td><button type="button" class="button-link obwp-bp-remove">Supprimer</button></td>
                    </tr>
                <?php endforeach; ?>
                <tr class="obwp-bp-empty"<?= $breakpoints ? ' hidden' : '' ?>><td colspan="5">Aucun palier : les réglages de style s'appliquent à tous les écrans.</td></tr>
            </tbody>
        </table>

        <p><button type="button" class="button obwp-bp-add">+ Ajouter un palier</button> <span class="obwp-bp-limit description" hidden><?= (int) $max ?> paliers au plus.</span></p>

        <p class="description">
            Les paliers sont rangés du plus large au plus étroit à l'enregistrement.
            L'identifiant est fixé à la création : renommer un palier ou changer sa largeur garde les réglages des blocs.
            Supprimer un palier garde ses réglages dans les blocs sans les appliquer : ils reviennent si tu recrées un palier du même nom.
            <br>Ajoute un palier seulement quand un vrai cas le demande : chaque palier se règle bloc par bloc.
            <br>Les conteneurs horizontaux passent en colonne sous la largeur du palier Tablette (1050 px s'il est supprimé ; le renommer garde le lien), sauf si tu choisis « En ligne » sur un palier.
        </p>
    </div>

    <?php submit_button('Enregistrer'); ?>
</form>

<template id="obwp-bp-row">
    <tr>
        <td>
            <span class="obwp-bp-icon dashicons dashicons-smartphone"></span>
            <select data-name="icon">
                <?php foreach ($icons as $icon => $label) : ?>
                    <option value="<?= esc_attr($icon) ?>" <?php selected('smartphone', $icon); ?>><?= esc_html($label) ?></option>
                <?php endforeach; ?>
            </select>
        </td>
        <td><input type="text" data-name="label" placeholder="Nom" required></td>
        <td><input type="number" data-name="max" min="200" max="5000" step="1" placeholder="600" required> px</td>
        <td><span class="description">Tiré du nom</span><input type="hidden" data-name="slug" value=""></td>
        <td><button type="button" class="button-link obwp-bp-remove">Supprimer</button></td>
    </tr>
</template>

<script>
(function () {
    const tbody = document.querySelector('.obwp-bp-table tbody');
    const addBtn = document.querySelector('.obwp-bp-add');
    const limit = document.querySelector('.obwp-bp-limit');
    const max = <?= (int) $max ?>;
    const rows = () => tbody.querySelectorAll('tr:not(.obwp-bp-empty)');
    const sync = () => {
        const count = rows().length;
        addBtn.disabled = count >= max;
        limit.hidden = count < max;
        tbody.querySelector('.obwp-bp-empty').hidden = count > 0;
    };
    tbody.addEventListener('change', e => {
        if (e.target.tagName === 'SELECT') e.target.closest('td').querySelector('.obwp-bp-icon').className = 'obwp-bp-icon dashicons dashicons-' + e.target.value;
    });
    tbody.addEventListener('click', e => {
        if (!e.target.classList.contains('obwp-bp-remove')) return;
        e.target.closest('tr').remove();
        sync();
    });
    let index = Date.now();
    addBtn.addEventListener('click', () => {
        if (rows().length >= max) return;
        const row = document.getElementById('obwp-bp-row').content.firstElementChild.cloneNode(true);
        index++;
        row.querySelectorAll('[data-name]').forEach(el => { el.name = 'obwp_breakpoints[rows][' + index + '][' + el.dataset.name + ']'; });
        tbody.appendChild(row);
        row.querySelector('[data-name="label"]').focus();
        sync();
    });
    sync();
})();
</script>

<style>
.obwp-breakpoints { background:#fff; border:1px solid #e5e7eb; border-radius:6px; padding:1.25rem 1.5rem; max-width:860px; }
.obwp-breakpoints h2 { margin-top:0; font-size:1rem; }
.obwp-bp-table { margin:1rem 0; }
.obwp-bp-table th, .obwp-bp-table td { vertical-align: middle; }
.obwp-bp-table input[type="text"] { width:100%; max-width:200px; }
.obwp-bp-table input[type="number"] { width:90px; }
.obwp-bp-icon { margin-right:4px; color:#50575e; vertical-align:middle; }
</style>
