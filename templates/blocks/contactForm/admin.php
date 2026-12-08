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

        <!-- Custom CSS (toujours en dernier) -->
        <?php if (in_array('custom_css', $this->fields)): ?>
        <div class="obwp-advanced-options">
            <input type="text" name="custom_css" placeholder="Custom CSS" class="obwp-input-full">
        </div>
        <?php endif; ?>

        <!-- Full Width Option -->
        <?php if (in_array('full-width', $this->fields)): ?>
        <div class="obwp-full-width-option">
            <label class="obwp-checkbox-label">
                <input type="checkbox" name="full-width">
                <span class="prevent-select change-cursor">Pleine largeur</span>
            </label>
        </div>
        <?php endif; ?>
    </div>
</div>
