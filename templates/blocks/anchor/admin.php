<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    
    <div class="obwp-block-body">

        <!-- Champs de contenu principal -->
        <div class="obwp-content-fields">
            <div class="flex-column wrap">
                <strong><?= $this->display_name ?></strong>
                <input type="text" name="anchor_id" value="<?= $data['anchor_id'] ?? '' ?>" placeholder="ID de l'ancre">
            </div>
        </div>

    </div>
</div>

<!--
Pour les WYSIWYG :
class="wysiwyg" ou wysiwyg-h2/h3 etc...

Pour les champs dynamiques :
    <?php //add_field_btn('input', 'video_link', 'Lien vidéo', 'Ajouter vidéo', 'notrad') ?>
    <div class="added-fields">
    </div>
-->

