<?php
// Onglet « Contact » de l'écran OBWP.
// Les adresses sont lues ailleurs avec obwp_get_contact_recipients().
$contact    = get_option('obwp_contact', []);
$recipients = $contact['recipients'] ?? [];
?>

<?php settings_errors(); ?>

<form method="post" action="options.php">
    <?php settings_fields('obwp_contact_group'); ?>

    <div class="obwp-option-section" style="background:#fff; border:1px solid #e5e7eb; border-radius:6px; padding:1.25rem 1.5rem; max-width:600px;">
        <h2 style="margin-top:0; font-size:1rem;">✉️ Destinataires des messages de contact</h2>
        <p class="description">
            Adresses qui reçoivent les messages envoyés par les visiteurs.<br>
            Si la liste est vide, l'adresse e-mail d'administration du site est utilisée
            (<?= esc_html(get_option('admin_email')) ?>).
        </p>

        <div class="obwp-contact-list">
            <?php foreach ($recipients ?: [''] as $email) : ?>
                <div class="obwp-contact-row">
                    <input type="email" name="obwp_contact[recipients][]" value="<?= esc_attr($email) ?>" class="regular-text" placeholder="contact@exemple.fr">
                    <button type="button" class="button obwp-contact-remove" aria-label="Retirer cette adresse">✕</button>
                </div>
            <?php endforeach; ?>
        </div>

        <p><button type="button" class="button obwp-contact-add">+ Ajouter une adresse</button></p>
    </div>

    <div class="obwp-option-section" style="background:#fff; border:1px solid #e5e7eb; border-radius:6px; padding:1.25rem 1.5rem; max-width:600px; margin-top:1.25rem;">
        <h2 style="margin-top:0; font-size:1rem;">📤 Expéditeur</h2>
        <p class="description">
            Nom et adresse qui apparaissent comme expéditeur des messages. Utilise une adresse du domaine du site
            (ex : contact@<?= esc_html(wp_parse_url(home_url(), PHP_URL_HOST)) ?>), sinon les messages risquent d'arriver en spam.
            Le visiteur est mis en « Répondre à ». Vide : expéditeur par défaut de WordPress.
        </p>
        <p><input type="text" name="obwp_contact[sender_name]" value="<?= esc_attr($contact['sender_name'] ?? '') ?>" class="regular-text" placeholder="Nom (ex : Contact <?= esc_attr(get_bloginfo('name')) ?>)"></p>
        <p><input type="email" name="obwp_contact[sender_email]" value="<?= esc_attr($contact['sender_email'] ?? '') ?>" class="regular-text" placeholder="Adresse d'expédition"></p>
    </div>

    <div class="obwp-option-section" style="background:#fff; border:1px solid #e5e7eb; border-radius:6px; padding:1.25rem 1.5rem; max-width:600px; margin-top:1.25rem;">
        <h2 style="margin-top:0; font-size:1rem;">🛡️ reCAPTCHA v2</h2>
        <p class="description">Clés Google reCAPTCHA v2 (case « Je ne suis pas un robot »). Si elles sont vides, le formulaire n'est protégé que par le honeypot.</p>
        <p><input type="text" name="obwp_contact[recaptcha_site_key]" value="<?= esc_attr($contact['recaptcha_site_key'] ?? '') ?>" class="regular-text code" placeholder="Clé du site" autocomplete="off"></p>
        <p><input type="text" name="obwp_contact[recaptcha_secret]" value="<?= esc_attr($contact['recaptcha_secret'] ?? '') ?>" class="regular-text code" placeholder="Clé secrète" autocomplete="off"></p>
    </div>

    <?php submit_button('Enregistrer'); ?>
</form>

<style>
.obwp-contact-list { display: flex; flex-direction: column; gap: 0.5rem; margin-top: 0.75rem; }
.obwp-contact-row { display: flex; gap: 0.5rem; align-items: center; }
</style>

<script>
(function () {
    const list = document.querySelector('.obwp-contact-list');

    function addRow() {
        const row = list.querySelector('.obwp-contact-row').cloneNode(true);
        row.querySelector('input').value = '';
        list.appendChild(row);
        row.querySelector('input').focus();
    }

    document.querySelector('.obwp-contact-add').addEventListener('click', addRow);

    list.addEventListener('click', (e) => {
        if (!e.target.classList.contains('obwp-contact-remove')) return;
        const rows = list.querySelectorAll('.obwp-contact-row');
        if (rows.length > 1) {
            e.target.closest('.obwp-contact-row').remove();
        } else {
            rows[0].querySelector('input').value = ''; // garde toujours un champ
        }
    });
})();
</script>
