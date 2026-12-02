jQuery(document).ready(function($) {
    buildWrap = document.querySelector('.build-wrap');
        renderWrap = document.querySelector('.render-wrap');
        editBtn = document.getElementById('edit-form');
        // formData = window.sessionStorage.getItem('formData'),
        editing = true;
        

    var toggleEdit = function() {
        document.body.classList.toggle('form-rendered', editing);
        editing = !editing;
    };
    // formBuilder = $(buildWrap).formBuilder(fbOptions).data('formBuilder');

    $(document).on('change','#parentService',function(){
        if($(this).val()!=0){
            $("#create_service_form").show();
            
        }else if($(this).val()==''){
            $("#create_service_form").hide();
            // $("ul#frmb-0").empty()
            //                 .css("border","3px dashed #ccc");
            $(".render-wrap").empty();
        }
    });
    

    $(document).on('click','.form-builder-save',function() {
        toggleEdit();
        $(renderWrap).formRender({
            dataType: 'json',
            formData: formBuilder.formData
        });

        //window.sessionStorage.setItem('formData', JSON.stringify(formBuilder.formData));
    });

    editBtn.onclick = function() {
        toggleEdit();
    };
});