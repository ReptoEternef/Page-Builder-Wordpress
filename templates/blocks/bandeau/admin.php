<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    
    <div class="obwp-block-body">

        <!-- Champs de contenu -->
        <div class="obwp-content-fields">
            <div class="obwp-field-row">

                <div class="obwp-field-col">
                    <input type="text" name="title" placeholder="Titre">
                    <textarea name="subtitle" placeholder="Sous-titre"></textarea>
                </div>

            </div>
        </div>
        
        <!-- Champs médias -->
        <div class="block-field" data-name="background">
            <label class="obwp-label">Image de fond</label>
            <button type="button" class="button select-media">Choisir une image</button>
            <div class="preview-container"></div>
        </div>
<!--         <div class="obwp-media-fields">
        </div>

        <div class="block-field" data-name="background">
            <label for="image">Background</label>
            <button type="button" class="button select-media">Choisir une image</button>
            <div class="preview-container"></div>
        </div> -->

    </div>
</div>