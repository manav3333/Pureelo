(function(){
	var nodemailer = require("nodemailer");
	var _ = require("lodash");
	// Office365 SERVICE
	const smtpConfig = {
        host: `${process.env.SMTP_HOST}`,
        port: 587,
        auth: {
            user: `${process.env.SMTP_USER}`,
            pass: `${process.env.SMTP_PASSWORD}`
        },
        tls: {
            // do not fail on invalid certs
            rejectUnauthorized: false
        }
    };
    var transporter = nodemailer.createTransport(smtpConfig);

	var defaultMailOptions = {
		from: "punjabtradco1999@gmail.com",
		to:   "punjabtradco1999@gmail.com"
	};

	module.exports.sendMail = function(mailOptions, callback){
		// console.log('mailOptions',mailOptions);

		if(typeof callback == 'undefined'){
			callback = function(err, info){
				if(err){
					console.log("Mail sending failed: "+err);
				}else{
					// console.log("Mail sent: "+info.response);
				}
				// console.log(mailOptions);
			};
		}
		_.defaults(mailOptions, defaultMailOptions);
		transporter.sendMail(mailOptions, callback);
	};
})();
