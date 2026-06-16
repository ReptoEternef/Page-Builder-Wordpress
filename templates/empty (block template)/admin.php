<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    
    <div class="obwp-block-body">

        <?php include_block_options('top_default', true, true, $this); ?>
        
        <!-- Champs de contenu principal -->
        <div class="obwp-content-fields">
            <input type="text" name="title" placeholder="Titre">
            <textarea class="wysiwyg-h2" type="text" name="slogan" placeholder="Slogan"></textarea>
            <textarea class="wysiwyg" type="text" name="slogan" placeholder="Slogan"></textarea>
        </div>
        
        <!-- Champs médias (images, vidéos) -->
        <?php if (in_array('background', $this->fields) || in_array('image', $this->fields)): ?>
            <div class="block-field" data-name="image_input_name">
                <label for="image">Background</label>
                <button type="button" class="button select-media">Choisir une image</button>

                <div class="preview-container"></div>
            </div>
        <?php endif; ?>
        
        <!-- Custom CSS (toujours en dernier) -->
        <?php if (in_array('custom_css', $this->fields)): ?>
        <div class="obwp-advanced-options">
            <textarea name="custom_css" id="" cols="30" rows="5" placeholder="Custom CSS"></textarea>
        </div>
        <?php endif; ?>
        
        <?php include_block_options('bottom_default', false, true, $this) ?>
    </div>
</div>

<!--
Pour les WYSIWYG :
class="wysiwyg" ou wysiwyg-h2/h3 etc...

Pour éviter la traduction :
data-field-trad="notrad"

Pour les champs dynamiques :
    <?php //add_field_btn('input', 'video_link', 'Lien vidéo', 'Ajouter vidéo', 'notrad') ?>
    <div class="added-fields">
    </div>
-->