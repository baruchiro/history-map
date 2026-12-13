'use strict';
// Call with the product's existing validators, never blindly copy source params.
function trackedMapUrl(origin,hash,incoming,policy){
 const out=new URL('/',origin);
 const campaign=policy.attribution(incoming);
 for(const [dest,src] of Object.entries({utm_source:'attribution_source',utm_medium:'attribution_medium',utm_campaign:'attribution_campaign',utm_content:'attribution_publication'})){
  if(campaign[src])out.searchParams.set(dest,campaign[src]);
 }
 const ref=policy.referralId(incoming);if(ref)out.searchParams.set('ref',ref);
 out.hash=hash;
 return out.href;
}
module.exports={trackedMapUrl};
