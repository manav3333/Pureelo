(function(){
    const mongoose = require('mongoose');
    
    const blogShema = mongoose.Schema({
        class_type: [{required: true, type:mongoose.Schema.Types.ObjectId, ref:'class_type'}],
        title: String,
        description: String,
        status: Boolean,
        created_at: Date,
        updated_at: Date,
        image: String
       
    });
    
    // on every save, add the date
    blogShema.pre('save', function(next) {
        // get the current date
        var currentDate = new Date();
    
        // change the updated_at field to current date
        this.updated_at = currentDate;
    
        // if created_at doesn't exist, add to that field
        if (!this.created_at)
        this.created_at = currentDate;
    
        next();
    });
    
    module.exports = mongoose.model("blog", blogShema);
    })();