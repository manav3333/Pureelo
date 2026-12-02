(function(){
    const mongoose = require('mongoose');
    
    const cmsPagesSchema = mongoose.Schema({
        title: String,
        name: String,
        description: String,
    });
    
    
    module.exports = mongoose.model("cms_page", cmsPagesSchema);
    })();