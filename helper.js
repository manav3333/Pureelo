(function(){
	var path = require('path');
	var crypto = require('crypto');
	function getModel(model){
		var modelFile = path.join(path.dirname(require.main.filename), 'models', model + '.js');
		return require(modelFile);
	}

	function password(pass){
		return crypto.createHash('md5').update(pass).digest('hex');
	}

	function getRandomNumber(range)
	{
		return Math.floor(Math.random() * range);
	}

	function getRandomNum()
	{
		var chars = "0123456789";
		return chars.substr( getRandomNumber(10), 1 );
	}

	function getRandomChar()
	{
		var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
		return chars.substr( getRandomNumber(26), 1 );
	}

	function randomID(size)
	{
		var str = "";
		for(var i = 0; i < size; i++)
		{
			if(i<3){
				str += getRandomChar();
			}else{
				str += getRandomNum();
			}
			
		}
		return str;
	}

	function slugify(string) {
	  	const a = 'àáâäæãåāăąçćčđďèéêëēėęěğǵḧîïíīįìłḿñńǹňôöòóœøōõőṕŕřßśšşșťțûüùúūǘůűųẃẍÿýžźż·/_,:;'
	  	const b = 'aaaaaaaaaacccddeeeeeeeegghiiiiiilmnnnnoooooooooprrsssssttuuuuuuuuuwxyyzzz------'
	  	const p = new RegExp(a.split('').join('|'), 'g')

	  	return string.toString().toLowerCase()
		    .replace(/\s+/g, '-') // Replace spaces with -
		    .replace(p, c => b.charAt(a.indexOf(c))) // Replace special characters
		    .replace(/&/g, '-and-') // Replace & with 'and'
		    .replace(/[^\w\-]+/g, '') // Remove all non-word characters
		    .replace(/\-\-+/g, '-') // Replace multiple - with single -
		    .replace(/^-+/, '') // Trim - from start of text
		    .replace(/-+$/, '') // Trim - from end of text
	}


	function sendPush(deviceType, deviceToken, message, payload, callback){
	}

	module.exports = {
		getModel: getModel,
		randomID: randomID,
		password: password,
		slugify: slugify,
		sendPush: sendPush
	};
})();
