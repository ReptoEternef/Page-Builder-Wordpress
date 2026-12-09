<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    
    <div class="obwp-block-body">

        <!-- Champs de contenu principal -->
        <div class="obwp-content-fields">
            <?php
                $args = [
                    'post_type' => 'movie',
                    'posts_per_page' => -1,
                ];
                $posts = get_posts($args);
                //echo $data['custom_post_type'];

                $custom_post_types = get_post_types([
                    '_builtin' => false
                ], 'objects');

                if (!empty($custom_post_types)) {
                    ?>
                    <label for="layout">Post types :</label>            
                    <select name="custom_post_type" id="">
                        <option value="" disabled selected>-- Choisissez une option --</option>
                        <?php
                        foreach ($custom_post_types as $slug => $cpt) {
                            if (str_starts_with($slug, 'acf')) continue;

                            ?> <option value="<?= esc_attr($slug) ?>" id=""><?= esc_attr($cpt->label) ?></option> <?php
                        }
                        ?>

                    </select>
                    <?php
                } else {
                    echo 'No custom cpost type created';
                }
            ?>
        </div>

    </div>
</div>

<!-- Pour les WYSIWYG :
class="wysiwyg" ou wysiwyg-h2/h3 etc... -->