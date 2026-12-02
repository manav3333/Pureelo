(function(){
    const mongoose = require('mongoose');
    
    const termsShema = mongoose.Schema({
        title: String,
        name: String,
        description: String,
    });
    
    
    module.exports = mongoose.model("term", termsShema);
    })();