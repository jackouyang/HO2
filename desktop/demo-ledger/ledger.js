function merge(existing,text){
 return {rows:[...existing],duplicates:0,errors:0}
}
if(typeof module!=='undefined')module.exports={merge}
