<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>

    <div class="obwp-block-body">

        <div class="obwp-content-fields">
            <p class="description">
                Affiche le formulaire de contact du site.
                Destinataires, expéditeur et reCAPTCHA se règlent dans
                <a href="<?= esc_url(admin_url('admin.php?page=obwp-theme-options&tab=contact')) ?>" target="_blank">Options du thème &gt; Contact</a>.
            </p>
        </div>

    </div>
</div>
