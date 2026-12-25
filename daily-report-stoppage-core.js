(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.DailyReportStoppageCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';

  function verifyWrittenShiftRows(options){
    const sheet=String(options.sheet||'Зогсолтын sheet');
    const actualRows=Array.isArray(options.actualRows)?options.actualRows.map(Number):[];
    const writtenRows=Array.isArray(options.writtenRows)?options.writtenRows.map(Number):[];
    const expectedRows=Number(options.expectedRows);
    const readCell=options.readCell;
    if(!Number.isInteger(expectedRows)||expectedRows<0)throw new Error(sheet+': хүлээгдсэн мөрийн тоо буруу.');
    if(typeof readCell!=='function')throw new Error(sheet+': нүд унших функц алга.');
    if(writtenRows.length!==expectedRows){
      throw new Error(sheet+': '+expectedRows+' мөр бичих ёстой ч экспорт '+writtenRows.length+' мөр бичсэн байна. Таталтыг зогсоолоо.');
    }
    if(actualRows.length!==expectedRows){
      throw new Error(sheet+': '+expectedRows+' мөр бичих ёстой ч Excel-д '+actualRows.length+' мөр баталгаажлаа. Таталтыг зогсоолоо.');
    }
    const writtenSet=new Set(writtenRows);
    if(writtenSet.size!==writtenRows.length)throw new Error(sheet+': нэг мөрийг давхар бичсэн байна.');
    const required=sheet==='Засварын зогсолт'?['C','F','H','I','J']:['C','E','F','G'];
    for(const rowNumber of actualRows){
      if(!writtenSet.has(rowNumber))throw new Error(sheet+': '+rowNumber+' мөр энэ экспортод бичигдээгүй байна.');
      const missing=required.filter(column=>String(readCell(rowNumber,column)??'').trim()==='');
      if(missing.length)throw new Error(sheet+': '+rowNumber+'-р мөрийн '+missing.join(', ')+' багана хоосон байна.');
    }
    const sorted=actualRows.slice().sort((a,b)=>a-b);
    return {
      count:sorted.length,
      firstRow:sorted.length?sorted[0]:null,
      lastRow:sorted.length?sorted[sorted.length-1]:null
    };
  }

  function rowRangeLabel(result,lastColumn){
    if(!result||!result.count)return 'мөргүй';
    const col=String(lastColumn||'K').toUpperCase();
    if(!/^[A-Z]{1,3}$/.test(col))throw new Error('Excel баганын нэр буруу.');
    return 'A'+result.firstRow+':'+col+result.lastRow;
  }

  return {verifyWrittenShiftRows,rowRangeLabel};
});
