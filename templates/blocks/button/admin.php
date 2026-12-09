<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    
    <div class="obwp-block-body">
        
        <!-- Champs de contenu principal -->
        <div class="obwp-content-fields">
            <input type="text" name="text" value="<?= $data['text'] ?? '' ?>" placeholder="Titre">
            <input type="text" name="link" value="<?= $data['link'] ?? '' ?>" placeholder="Lien">
        </div>

    </div>
</div>
