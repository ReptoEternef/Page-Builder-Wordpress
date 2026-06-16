<?php
/**
 * @var object $block
 */
?>

<!-- Options système (layouts, contexte couleur, etc.) -->
<?php if (!empty($block->layouts) || in_array('color_context', $block->fields)): ?>
<div class="obwp-system-options">
    <?php 
    obwp_dropdown($block, 'layout');
    obwp_dropdown($block, 'color_context');
    ?>
</div>
<?php endif; ?>