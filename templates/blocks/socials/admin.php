<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    
    <div class="obwp-block-body">

        <!-- Champs de contenu principal -->
        <div class="obwp-content-fields">
            <label for="">Instagram</label>
            <input type="text" name="instagram" id="" placeholder="https://www.instagram.com/..." data-field-trad="notrad">

            <label for="">Facebook</label>
            <input type="text" name="facebook" id="" placeholder="https://www.facebook.com/..." data-field-trad="notrad">

            <label for="">Youtube</label>
            <input type="text" name="youtube" id="" placeholder="https://www.youtube.com/@..." data-field-trad="notrad">
        </div>
        
        <!-- Champs médias (images, vidéos) -->
        <?php if (in_array('background', $this->fields) || in_array('image', $this->fields)): ?>
            <div class="block-field" data-name="image_input_name">
                <label for="image">Background</label>
                <button type="button" class="button select-media">Choisir une image</button>

                <div class="preview-container"></div>
            </div>
        <?php endif; ?>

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