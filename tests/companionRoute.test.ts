import assert from 'node:assert/strict';
import {companionRoute} from '../src/utils/companionRoute';
const route=(path:string,choice:string|null=null,lang='en-US',library=false,phone=true)=>
 companionRoute(new URL(path,'https://example.org/'),choice,lang,library,phone);
assert.ok(route('/?from=website'));
assert.ok(route('/?companion=1',null,'fr',true,false));
assert.ok(!route('/?companion=0','1'));
assert.ok(!route('/',null,'de'));
assert.ok(!route('/',null,'en',true));
for(const p of ['/desktop-login','/email-signin','/?premium=1','/?game=A&ask=B','/?steamId=1','/?upgrade=success','/?portal=done','/#settings','/?new=0'])assert.ok(!route(p,'1'),p);
