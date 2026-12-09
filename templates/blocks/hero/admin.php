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
                    <input type="text" name="subtitle" placeholder="Sous-titre">
                    <textarea name="slogan" placeholder="Slogan"></textarea>
                </div>

                <div class="obwp-field-col">
                    <input type="text" name="btn1" placeholder="Bouton 1">
                    <input type="text" name="btn1_link" placeholder="Lien - Bouton 1">
                    <input type="text" name="btn2" placeholder="Bouton 2">
                    <input type="text" name="btn2_link" placeholder="Lien - Bouton 2">
                </div>

            </div>
        </div>
        
        <!-- Champs médias -->
        <div class="obwp-media-fields">
            <div class="block-field" data-name="background">
                <label class="obwp-label">Image de fond</label>
                <button type="button" class="button select-media">Choisir une image</button>
                <div class="preview-container"></div>
            </div>
        </div>

    </div>
</div>