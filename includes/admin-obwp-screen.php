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
    <h1 class="obwp-screen-title">
        ⚙️ Options OBWP
        <button type="button" class="obwp-screen-dark-toggle"></button>
    </h1>

    <nav class="nav-tab-wrapper">
        <?php foreach ($tabs as $slug => $tab) : ?>
            <a
                href="<?= esc_url(admin_url('admin.php?page=obwp-theme-options&tab=' . $slug)) ?>"
                class="nav-tab <?= $slug === $active_tab ? 'nav-tab-active' : '' ?>"
            ><?php if (!empty($tab['icon'])) : ?><span class="dashicons dashicons-<?= esc_attr($tab['icon']) ?> obwp-tab-icon" aria-hidden="true"></span><?php endif; ?><?= esc_html($tab['label'] ?? $slug) ?></a>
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

<script>
// Mode sombre, même choix que dans le page builder (localStorage obwp_builder_dark, classe posée dans admin_head)
(function () {
    const btn = document.querySelector('.obwp-screen-dark-toggle');
    const render = () => {
        const dark = document.documentElement.classList.contains('obwp-dark');
        btn.textContent = dark ? '☀ Mode clair' : '☾ Mode sombre';
        btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    };
    btn.addEventListener('click', () => {
        const dark = !document.documentElement.classList.contains('obwp-dark');
        document.documentElement.classList.toggle('obwp-dark', dark);
        try { localStorage.setItem('obwp_builder_dark', dark ? '1' : '0'); } catch (e) {}
        render();
    });
    document.addEventListener('obwp-dark-change', render); // bouton de la barre d'admin
    render();
})();
</script>
