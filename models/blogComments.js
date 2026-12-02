(function(){
    const mongoose = require('mongoose');

    const blogCommentSchema = mongoose.Schema({
        blog_id: {
            type:mongoose.Schema.Types.ObjectId,
            ref: 'blog',
            required: true,
        },
        name:{
            type: String,
            required: true
        },
        email:{
            type: String,
            required: true
        },
        message:{
            type: String,
            required: true,
        },
        created_at: Date
    });
        
  
    blogCommentSchema.pre('save', function(next) {
      
        var currentDate = new Date();
    
        this.created_at = currentDate;
    
        next();
    });
   

    module.exports = mongoose.model("blogComment", blogCommentSchema);
})();