<?php
// Onglet « Mises à jour » de l'écran OBWP.
// $themeUpdateChecker est créé dans includes/theme-updater.php.
$checker    = $GLOBALS['themeUpdateChecker'] ?? null;
$parent     = wp_get_theme(get_template());
$last_check = $checker ? $checker->getUpdateState()->getLastCheck() : 0;
$update     = $checker ? $checker->getUpdate() : null;
$errors     = get_transient('obwp_update_check_errors');
$force_url  = wp_nonce_url(
    admin_url('admin.php?page=obwp-theme-options&tab=updates&obwp_force_update_check=1'),
    'obwp_force_update_check'
);
?>

<?php if (!$checker) : ?>
    <div class="notice notice-error inline"><p>❌ Le système de mise à jour (plugin-update-checker) n'est pas chargé.</p></div>
<?php endif; ?>

<?php if (!empty($errors)) : ?>
    <div class="notice notice-error inline">
        <p>❌ Erreur lors de la dernière vérification :</p>
        <ul>
            <?php foreach ($errors as $error) : ?>
                <li><?= esc_html($error) ?></li>
            <?php endforeach; ?>
        </ul>
    </div>
<?php elseif (isset($_GET['checked'])) : ?>
    <div class="notice notice-success inline"><p>✅ Vérification effectuée.</p></div>
<?php endif; ?>

<table class="form-table" role="presentation">
    <tr>
        <th scope="row">Thème parent</th>
        <td><?= esc_html($parent->get('Name')) ?> <strong><?= esc_html($parent->get('Version')) ?></strong></td>
    </tr>
    <?php if (is_child_theme()) : $child = wp_get_theme(); ?>
        <tr>
            <th scope="row">Thème enfant</th>
            <td><?= esc_html($child->get('Name')) ?> <strong><?= esc_html($child->get('Version')) ?></strong></td>
        </tr>
    <?php endif; ?>
    <tr>
        <th scope="row">Dernière vérification</th>
        <td>
            <?= $last_check
                ? esc_html(wp_date(get_option('date_format') . ' ' . get_option('time_format'), $last_check))
                : 'Jamais' ?>
        </td>
    </tr>
    <tr>
        <th scope="row">Mise à jour disponible</th>
        <td>
            <?php if ($update) : ?>
                <strong><?= esc_html($update->version) ?></strong>
                — <a href="<?= esc_url(admin_url('update-core.php')) ?>">voir dans Tableau de bord &gt; Mises à jour</a>
            <?php else : ?>
                Aucune, le thème est à jour.
            <?php endif; ?>
        </td>
    </tr>
</table>

<p><a href="<?= esc_url($force_url) ?>" class="button button-primary">Vérifier les mises à jour maintenant</a></p>
