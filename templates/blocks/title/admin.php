<div class="obwp-block-admin">
    <div class="obwp-block-header">
        <strong class="obwp-block-title"><?= $this->display_name ?></strong>
    </div>
    
    <div class="obwp-block-body">

        <?php include_block_options('top_default', true, false, $this); ?>
        
        <!-- Champs de contenu principal -->
        <div class="obwp-content-fields">
            <b>Titre</b>
            <textarea class="wysiwyg-h2" name="title" rows="1"></textarea>
            <b>Sous-titre</b>
            <textarea class="wysiwyg-h3" name="subtitle" rows="1"></textarea>
        </div>

        <?php include_block_options('bottom_default', false, true, $this) ?>
    </div>
</div>

<!-- Pour les WYSIWYG :
class="wysiwyg" ou wysiwyg-h2/h3 etc... -->