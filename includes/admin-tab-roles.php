<?php
// Onglet « Droits » de l'écran OBWP : quels rôles reçoivent les capacités du page builder.
// Les capacités sont déclarées dans obwp_get_builder_caps() et ajoutées à la volée (filtre user_has_cap, functions.php).
$roles_caps = obwp_get_roles_caps();

// Colonnes : titre court + ce que le droit permet
$columns = [
    'obwp_manage_blocks'    => ['title' => 'Structure des blocs', 'desc' => 'Ajouter, insérer, dupliquer, déplacer et supprimer des blocs'],
    'obwp_container_layout' => ['title' => 'Mise en page des conteneurs', 'desc' => 'Disposition, pleine largeur et texture des conteneurs'],
    'obwp_advanced_options' => ['title' => 'Options avancées',    'desc' => 'CSS personnalisé et classes CSS des blocs'],
];

// Noms français des rôles WordPress de base (les rôles ajoutés par un plugin ou un thème gardent leur nom)
$fr_names = [
    'administrator' => 'Administrateur',
    'editor'        => 'Éditeur',
    'author'        => 'Auteur',
    'contributor'   => 'Contributeur',
    'subscriber'    => 'Abonné',
];

// Seuls les rôles qui peuvent modifier des pages ont accès au builder
$roles_with_access    = [];
$roles_without_access = [];
foreach (wp_roles()->role_objects as $slug => $role_object) {
    if ($slug === 'administrator') continue;
    $name = $fr_names[$slug] ?? translate_user_role(wp_roles()->role_names[$slug] ?? $slug);
    if ($role_object->has_cap('edit_pages')) {
        $roles_with_access[$slug] = $name;
    } else {
        $roles_without_access[] = $name;
    }
}
?>

<?php settings_errors(); ?>

<form method="post" action="options.php">
    <?php settings_fields('obwp_roles_group'); ?>

    <div class="obwp-option-section obwp-roles">
        <h2>🔐 Qui peut faire quoi dans l'éditeur de pages</h2>
        <p class="description">
            Tous ceux qui ont accès à l'éditeur de pages peuvent modifier le <strong>contenu</strong> des blocs (textes, images, liens).
            Coche ce que chaque rôle peut faire <strong>en plus</strong>.
        </p>

        <table class="widefat obwp-roles-table">
            <thead>
                <tr>
                    <th>Rôle</th>
                    <?php foreach ($columns as $column) : ?>
                        <th>
                            <strong><?= esc_html($column['title']) ?></strong>
                            <span class="obwp-roles-desc"><?= esc_html($column['desc']) ?></span>
                        </th>
                    <?php endforeach; ?>
                </tr>
            </thead>
            <tbody>
                <tr class="obwp-roles-admin">
                    <td><strong>Administrateur</strong></td>
                    <?php foreach ($columns as $cap => $column) : ?>
                        <td><input type="checkbox" checked disabled aria-label="Administrateur : toujours autorisé"> <span class="obwp-roles-desc">Toujours autorisé</span></td>
                    <?php endforeach; ?>
                </tr>
                <?php foreach ($roles_with_access as $slug => $name) : ?>
                    <tr>
                        <td><strong><?= esc_html($name) ?></strong></td>
                        <?php foreach ($columns as $cap => $column) : ?>
                            <td>
                                <input
                                    type="checkbox"
                                    name="obwp_roles[<?= esc_attr($cap) ?>][]"
                                    value="<?= esc_attr($slug) ?>"
                                    aria-label="<?= esc_attr($name . ' : ' . $column['title']) ?>"
                                    <?php checked(in_array($slug, (array) ($roles_caps[$cap] ?? []), true)); ?>
                                >
                            </td>
                        <?php endforeach; ?>
                    </tr>
                <?php endforeach; ?>
            </tbody>
        </table>

        <p class="description" style="margin-top:1rem;">
            Seuls les rôles qui peuvent modifier les pages sont listés. Un nouveau rôle qui en a le droit (par exemple un futur rôle « Client ») apparaîtra ici automatiquement.
            <?php if ($roles_without_access) : ?>
                <br>Sans accès à l'éditeur de pages sur ce site : <?= esc_html(implode(', ', $roles_without_access)) ?>.
            <?php endif; ?>
            <br>Ces droits sont aussi vérifiés à l'enregistrement de la page, pas seulement dans l'affichage.
        </p>
    </div>

    <?php submit_button('Enregistrer'); ?>
</form>

<style>
.obwp-roles { background:#fff; border:1px solid #e5e7eb; border-radius:6px; padding:1.25rem 1.5rem; max-width:900px; }
.obwp-roles h2 { margin-top:0; font-size:1rem; }
.obwp-roles-table { margin-top:1rem; }
.obwp-roles-table th, .obwp-roles-table td { vertical-align: middle; }
.obwp-roles-table th:not(:first-child), .obwp-roles-table td:not(:first-child) { width: 26%; }
.obwp-roles-desc { display:block; font-weight:normal; color:#646970; font-size:12px; margin-top:2px; }
.obwp-roles-table td .obwp-roles-desc { display:inline; margin-left:4px; }
.obwp-roles-admin td { background:#f6f7f7; }
</style>
