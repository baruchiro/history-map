'use strict';
const destination=HistoryShareLink.mapFromShare(location.href,HistoryViewState);
if(destination){
 document.getElementById('open-map').href=destination;
 location.replace(destination);
}else{
 document.getElementById('opening').textContent='קישור התצוגה אינו תקין.';
}
