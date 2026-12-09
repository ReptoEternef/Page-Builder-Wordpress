<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    
    <div class="obwp-block-body">

        <!-- Champs médias (images, vidéos) -->
        <div class="block-field" data-name="gallery" data-multiple="true">
            <label for="image">Galerie</label>
            <button type="button" class="button select-media">Choisir des images</button>

            <div class="preview-container"></div>
        </div>
        
        <!-- Options d'affichage (Pleine largeur est dans l'onglet Style) -->
        <?php if (in_array('full-width', $this->fields)): ?>
        <div class="obwp-full-width-option">
            <label for="obwp-checkbox-label">
                <input type="checkbox" name="display_desc">
                <span class="prevent-select change-cursor">Afficher la description</span>
            </label>
            <label for="obwp-checkbox-label">
                <input type="checkbox" name="display_capt">
                <span class="prevent-select change-cursor">Afficher la caption</span>
            </label>
            <label for="obwp-checkbox-label">
                <input type="checkbox" name="display_overlay">
                <span class="prevent-select change-cursor">Afficher l'overlay</span>
            </label>
            <label for="obwp-checkbox-label">
                <input type="checkbox" name="isDownloadable">
                <span class="prevent-select change-cursor">Téléchargeables</span>
            </label>
            <label for="obwp-checkbox-label">
                <input type="checkbox" name="see_more" data-field-trad="notrad">
                <span class="prevent-select change-cursor">Voir plus (tel)</span>
            </label>
        </div>
        <?php endif; ?>
    </div>
</div>

<!-- Pour les WYSIWYG :
class="wysiwyg" ou wysiwyg-h2/h3 etc... -->