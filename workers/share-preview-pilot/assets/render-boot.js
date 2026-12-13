'use strict';
// First-party fixture excludes analytics, avoids external fonts and assets.
const historyAnalytics={record(){},listOpened(){},visit(){},excluded(){return true},excludeBrowser(){},includeBrowser(){},reason(){return 'preview';}};
const ownPreviewRequest=new URLSearchParams(location.search).get('state');
if(ownPreviewRequest)history.replaceState(null,'','#'+ownPreviewRequest);
