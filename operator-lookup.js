'use strict';
function normalizeName(value){return String(value==null?'':value).normalize('NFKC').toLocaleLowerCase().replace(/[.。]/g,' ').replace(/[^\\p{L}\\p{M}\\p{N}]+/gu,' ').replace(/\\s+/g,' ').trim();}
function findMentionedOperator(operators,question){const q=normalizeName(question),tokens=q.split(' ');if(!q)return[];return(operators||[]).filter(function(o){const full=normalizeName(o.full_name);if(!full)return false;if(q.includes(full))return true;return full.split(' ').some(function(p){return p.length>=4&&tokens.some(function(t){return t===p||t.startsWith(p)||p.startsWith(t);});});});}
function isEmployeeLookupQuestion(question){return /(?:ets\\s*(?:code|код)|ets\\s*дугаар|ажилтны?\\s*(?:код|мэдээлэл|лавлах)|албан тушаал|ямар ажилтай|ямар албан тушаалтай)/u.test(normalizeName(question));}
function isOperatorProductionQuestion(question){return /(?:бүтээл|бүтээлийг|бүтээлээ|үйлдвэрлэл|метр|тайлан)/u.test(normalizeName(question));}
function isOperatorGroupingQuestion(question){const q=normalizeName(question);return /оператор/u.test(q)&&/(?:нэрээр|тус бүр|бүрээр|бүрийн|аар|оор|ангил|задал|эрэмбэл)/u.test(q)&&/(?:бүтээл|тайлан|гарга|харуул|үзүүл)/u.test(q);}
module.exports={normalizeName,findMentionedOperator,isEmployeeLookupQuestion,isOperatorProductionQuestion,isOperatorGroupingQuestion};
