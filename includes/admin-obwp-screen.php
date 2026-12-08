<?php
// Écran admin OBWP : navigation par onglets.
// Les onglets sont déclarés via obwp_get_admin_tabs() (filtre 'obwp_admin_tabs').
$tabs = obwp_get_admin_tabs();
$active_tab = sanitize_key($_GET['tab'] ?? '');
if (!isset($tabs[$active_tab])) {
    $active_tab = array_key_first($tabs);
}
?>

<div class="wrap">
    <h1>⚙️ Options OBWP</h1>

    <nav class="nav-tab-wrapper">
        <?php foreach ($tabs as $slug => $tab) : ?>
            <a
                href="<?= esc_url(admin_url('admin.php?page=obwp-theme-options&tab=' . $slug)) ?>"
                class="nav-tab <?= $slug === $active_tab ? 'nav-tab-active' : '' ?>"
            ><?= esc_html($tab['label'] ?? $slug) ?></a>
        <?php endforeach; ?>
    </nav>

    <div class="obwp-admin-tab" style="margin-top: 1.25rem;">
        <?php
        $tab = $tabs[$active_tab] ?? null;
        if ($tab && !empty($tab['callback']) && is_callable($tab['callback'])) {
            call_user_func($tab['callback']);
        } elseif ($tab && !empty($tab['file']) && file_exists($tab['file'])) {
            include $tab['file'];
        }
        ?>
    </div>
</div>
