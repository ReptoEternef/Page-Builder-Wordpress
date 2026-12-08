<?php
/**
 * Formulaire de contact OBWP
 * - Rendu : bloc contactForm et shortcode [contact_form] (compatibilité avec les anciens plugins « Contact Form <site> »)
 *   Les deux utilisent templates/partials/contact-form.twig (surchargeable par un thème enfant).
 * - Envoi : admin-post.php?action=obwp_contact
 * - Réglages : écran OBWP > onglet Contact (option obwp_contact)
 * - Messages enregistrés dans le CPT « email » (même CPT que les anciens plugins, pour garder l'historique)
 */

if (!defined('ABSPATH')) {
    exit;
}

/**
 * Textes du formulaire selon la langue courante (repli sur le français).
 */
function obwp_contact_form_texts() {
    $texts = [
        'fr' => [
            'name' => 'Nom', 'name_ph' => 'Votre nom',
            'email' => 'Email', 'email_ph' => 'Votre adresse mail',
            'message' => 'Message', 'message_ph' => 'Votre message',
            'send' => 'Envoyer',
            'ok' => 'Message envoyé !',
            'invalid' => 'Merci de remplir tous les champs avec une adresse mail valide.',
            'recaptcha_failed' => 'Vérification reCAPTCHA échouée. Veuillez réessayer.',
            'mail_failed' => 'Le message n\'a pas pu être envoyé. Veuillez réessayer plus tard.',
        ],
        'en' => [
            'name' => 'Name', 'name_ph' => 'Your name',
            'email' => 'Email', 'email_ph' => 'Your email address',
            'message' => 'Message', 'message_ph' => 'Your message',
            'send' => 'Send',
            'ok' => 'Message sent!',
            'invalid' => 'Please fill in all fields with a valid email address.',
            'recaptcha_failed' => 'reCAPTCHA verification failed. Please try again.',
            'mail_failed' => 'Your message could not be sent. Please try again later.',
        ],
        'es' => [
            'name' => 'Nombre', 'name_ph' => 'Su nombre',
            'email' => 'Email', 'email_ph' => 'Su correo electrónico',
            'message' => 'Mensaje', 'message_ph' => 'Su mensaje',
            'send' => 'Enviar',
            'ok' => '¡Mensaje enviado!',
            'invalid' => 'Por favor, rellene todos los campos con un correo electrónico válido.',
            'recaptcha_failed' => 'La verificación reCAPTCHA ha fallado. Inténtelo de nuevo.',
            'mail_failed' => 'No se ha podido enviar el mensaje. Inténtelo más tarde.',
        ],
    ];
    $texts['esp'] = $texts['es']; // le thème utilise aussi « esp » (menus primary_esp)

    $lang = obwp_get_current_lang();
    return $texts[$lang] ?? $texts['fr'];
}

/**
 * Données passées au template partials/contact-form.twig.
 */
function obwp_contact_form_context() {
    $settings = get_option('obwp_contact', []);
    $lang     = obwp_get_current_lang();
    $status   = sanitize_key($_GET['obwp_contact'] ?? '');
    $texts    = obwp_contact_form_texts();

    return [
        'action'     => admin_url('admin-post.php'),
        'redirect'   => remove_query_arg('obwp_contact'), // URL courante (relative), revalidée à l'envoi
        'site_key'   => $settings['recaptcha_site_key'] ?? '',
        'hl'         => $lang === 'esp' ? 'es' : $lang,
        'status'     => isset($texts[$status]) && in_array($status, ['ok', 'invalid', 'recaptcha_failed', 'mail_failed'], true) ? $status : '',
        'texts'      => $texts,
    ];
}

/**
 * HTML du formulaire (utilisé par le shortcode).
 */
function obwp_contact_form_html() {
    // CSS du bloc (enfant puis parent), chargé seulement là où le formulaire apparaît
    obwp_enqueue_blocks_assets([['type' => 'contactForm']]);

    $context = \Timber\Timber::context();
    $context['contact'] = obwp_contact_form_context();
    return \Timber\Timber::compile('partials/contact-form.twig', $context);
}

// Shortcode [contact_form] : seulement si l'ancien plugin ne l'a pas déjà déclaré (transition)
add_action('init', function() {
    if (!shortcode_exists('contact_form')) {
        add_shortcode('contact_form', 'obwp_contact_form_html');
    }
});

// CPT des messages reçus : seulement si l'ancien plugin ne l'a pas déjà déclaré (transition)
add_action('init', function() {
    if (post_type_exists('email')) {
        return;
    }

    register_post_type('email', [
        'labels' => [
            'name'          => 'Emails',
            'singular_name' => 'Email',
            'add_new_item'  => 'Ajouter un email',
            'edit_item'     => "Modifier l'email",
        ],
        'public'       => false,
        'has_archive'  => false,
        'show_in_rest' => false,
        'supports'     => ['title'],
        'menu_icon'    => 'dashicons-email',
        'capabilities' => [
            'create_posts' => 'do_not_allow',
        ],
        'map_meta_cap' => true,
        'show_ui'      => true,
        'show_in_menu' => true, // menu « Emails » dans la sidebar, comme les anciens plugins
    ]);

    // Affiche le contenu du message sous le titre
    add_action('edit_form_after_title', function($post) {
        if ($post->post_type !== 'email') return;
        $from_email = get_post_meta($post->ID, 'cfm_from_email', true);
        if ($from_email) {
            echo '<p><strong>Répondre à :</strong> <a href="mailto:' . esc_attr($from_email) . '">' . esc_html($from_email) . '</a></p>';
        }
        echo '<p><strong>Envoi :</strong> ' . obwp_contact_mail_status_html($post->ID) . '</p>';
        echo '<p>' . nl2br(esc_html($post->post_content)) . '</p>';
    });
}, 20);

/**
 * Statut d'envoi d'un email enregistré (métas posées par obwp_contact_handle_submit()).
 */
function obwp_contact_mail_status_html($post_id) {
    $status = get_post_meta($post_id, 'obwp_mail_status', true);

    if ($status === 'sent') {
        return '<span style="color:#008a20;">✅ Envoyé</span>';
    }
    if ($status === 'failed') {
        $error = get_post_meta($post_id, 'obwp_mail_error', true);
        return '<span style="color:#d63638;">❌ Échec</span>' . ($error ? '<br><small>' . esc_html($error) . '</small>' : '');
    }
    if ($status === 'pending') {
        return '<span style="color:#dba617;">⚠️ Non confirmé</span>';
    }
    return '—'; // messages des anciens plugins : statut inconnu
}

// Colonne « Envoi » dans la liste des emails (avant la date)
add_filter('manage_email_posts_columns', function($columns) {
    $date = $columns['date'] ?? null;
    unset($columns['date']);
    $columns['obwp_mail_status'] = 'Envoi';
    if ($date) {
        $columns['date'] = $date;
    }
    return $columns;
});

add_action('manage_email_posts_custom_column', function($column, $post_id) {
    if ($column === 'obwp_mail_status') {
        echo obwp_contact_mail_status_html($post_id);
    }
}, 10, 2);

// Colonne « Envoi » triable (ordre alphabétique du statut : failed, pending, sent)
add_filter('manage_edit-email_sortable_columns', function($columns) {
    $columns['obwp_mail_status'] = 'obwp_mail_status';
    return $columns;
});

// LEFT JOIN sur la méta du statut : garde aussi les messages des anciens plugins (sans statut, en tête en ordre croissant)
add_filter('posts_clauses', function($clauses, $query) {
    global $wpdb;
    if (!is_admin() || !$query->is_main_query() || $query->get('post_type') !== 'email' || $query->get('orderby') !== 'obwp_mail_status') {
        return $clauses;
    }
    $order = strtoupper($query->get('order')) === 'DESC' ? 'DESC' : 'ASC';
    $clauses['join']   .= " LEFT JOIN {$wpdb->postmeta} AS obwp_ms ON ({$wpdb->posts}.ID = obwp_ms.post_id AND obwp_ms.meta_key = 'obwp_mail_status')";
    $clauses['orderby'] = "obwp_ms.meta_value {$order}, {$wpdb->posts}.post_date DESC";
    return $clauses;
}, 10, 2);

// Filtre par statut d'envoi au-dessus de la liste des emails
function obwp_contact_status_filter_choices() {
    return [
        ''        => 'Tous les statuts',
        'sent'    => '✅ Envoyés',
        'failed'  => '❌ Échecs',
        'pending' => '⚠️ Non confirmés',
        'unknown' => '— Sans statut (anciens messages)',
    ];
}

add_action('restrict_manage_posts', function($post_type) {
    if ($post_type !== 'email') {
        return;
    }
    $current = sanitize_key($_GET['obwp_status'] ?? '');
    echo '<select name="obwp_status">';
    foreach (obwp_contact_status_filter_choices() as $value => $label) {
        echo '<option value="' . esc_attr($value) . '"' . selected($current, $value, false) . '>' . esc_html($label) . '</option>';
    }
    echo '</select>';
});

add_action('pre_get_posts', function($query) {
    if (!is_admin() || !$query->is_main_query() || $query->get('post_type') !== 'email') {
        return;
    }
    $status = sanitize_key($_GET['obwp_status'] ?? '');
    if ($status === '' || !array_key_exists($status, obwp_contact_status_filter_choices())) {
        return;
    }
    $query->set('meta_query', [
        $status === 'unknown'
            ? ['key' => 'obwp_mail_status', 'compare' => 'NOT EXISTS']
            : ['key' => 'obwp_mail_status', 'value' => $status],
    ]);
});

// Traitement de l'envoi (visiteurs et utilisateurs connectés)
add_action('admin_post_nopriv_obwp_contact', 'obwp_contact_handle_submit');
add_action('admin_post_obwp_contact', 'obwp_contact_handle_submit');

function obwp_contact_handle_submit() {
    $settings = get_option('obwp_contact', []);

    $redirect = wp_validate_redirect(wp_unslash($_POST['redirect'] ?? ''), '') ?: (wp_get_referer() ?: home_url());
    $back = function($status) use ($redirect) {
        wp_safe_redirect(add_query_arg('obwp_contact', $status, $redirect) . '#obwp-contact-form');
        exit;
    };

    // 1. Honeypot : on fait comme si tout allait bien, sans rien envoyer
    if (!empty($_POST['website'])) {
        $back('ok');
    }

    // 2. Validation
    $name    = sanitize_text_field(wp_unslash($_POST['name'] ?? ''));
    $email   = sanitize_email(wp_unslash($_POST['email'] ?? ''));
    $message = sanitize_textarea_field(wp_unslash($_POST['message'] ?? ''));

    if ($name === '' || !is_email($email) || $message === '' || mb_strlen($name) > 200 || mb_strlen($message) > 10000) {
        $back('invalid');
    }

    // 3. reCAPTCHA (seulement si les clés sont renseignées dans l'onglet Contact)
    if (!empty($settings['recaptcha_secret'])) {
        $response = wp_remote_post('https://www.google.com/recaptcha/api/siteverify', [
            'timeout' => 10,
            'body'    => [
                'secret'   => $settings['recaptcha_secret'],
                'response' => sanitize_text_field(wp_unslash($_POST['g-recaptcha-response'] ?? '')),
                'remoteip' => $_SERVER['REMOTE_ADDR'] ?? '',
            ],
        ]);
        $result = json_decode(wp_remote_retrieve_body($response), true);
        if (empty($result['success'])) {
            $back('recaptcha_failed');
        }
    }

    // 4. Enregistrement dans le CPT AVANT l'envoi : le message reste retrouvable même si wp_mail() échoue
    //    (mêmes métas que les anciens plugins)
    $post_id = wp_insert_post([
        'post_type'    => 'email',
        'post_title'   => 'Message de ' . $name . ' [' . $email . ']',
        'post_content' => $message,
        'post_status'  => 'publish',
        'meta_input'   => [
            'cfm_from_name'  => $name,
            'cfm_from_email' => $email,
            'obwp_mail_status' => 'pending', // reste « pending » si PHP plante pendant l'envoi
        ],
    ]);

    // 5. Envoi
    $site_name  = wp_specialchars_decode(get_bloginfo('name'), ENT_QUOTES);
    $clean_name = str_replace(['"', '<', '>', ','], '', $name);

    $subject = '[' . $site_name . '] Nouveau message de ' . $clean_name;
    $body    = "Nom : $name\nEmail : $email\n\n$message";
    $headers = ['Reply-To: ' . $clean_name . ' <' . $email . '>'];

    if (!empty($settings['sender_email'])) {
        $sender_name = str_replace(['"', '<', '>', ','], '', $settings['sender_name'] ?? '') ?: $site_name;
        $headers[]   = 'From: ' . $sender_name . ' <' . $settings['sender_email'] . '>';
    }

    // Récupère le message d'erreur de wp_mail() s'il échoue
    $mail_error = '';
    $catch_error = function($wp_error) use (&$mail_error) {
        $mail_error = $wp_error->get_error_message();
    };
    add_action('wp_mail_failed', $catch_error);
    $sent = wp_mail(obwp_get_contact_recipients(), $subject, $body, $headers);
    remove_action('wp_mail_failed', $catch_error);

    // 6. Statut d'envoi sur l'email enregistré (colonne « Envoi » de la liste)
    if ($post_id && !is_wp_error($post_id)) {
        update_post_meta($post_id, 'obwp_mail_status', $sent ? 'sent' : 'failed');
        if (!$sent && $mail_error) {
            update_post_meta($post_id, 'obwp_mail_error', $mail_error);
        }
    }

    $back($sent ? 'ok' : 'mail_failed');
}
