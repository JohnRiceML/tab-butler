/** Run the actual post-creation continuations with controlled provider replies. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { transformSync } from 'esbuild';
const source=readFileSync(new URL('../src/content/x-copilot.ts',import.meta.url),'utf8');
const parsed=ts.createSourceFile('x.ts',source,ts.ScriptTarget.Latest,true);
const names=new Set(['polishRoughIdea','rewriteIdea']);
const selected=parsed.statements.filter(n=>ts.isFunctionDeclaration(n)&&names.has(n.name?.text));
assert.equal(selected.length,names.size);
const js=transformSync(selected.map(n=>n.getText(parsed)).join('\n'),{loader:'ts'}).code;
function fixture(send) {
  const messages=[];
  const context={send, roughIdea:'A specific original thought', roughBusy:false,roughError:undefined,
    goobiDrafting:false, ideaBusy:new Set(),ideaUndo:new Map(),ideaQueue:[],expandedIdeas:new Set(),
    renderDock(){},refreshGoobi(){},persistIdeas(){},newIdeaId:()=> 'new-draft',classifyShape:()=> 'one-liner',
    friendlyErr:e=>e,toast:m=>messages.push(m)};
  runInNewContext(js+'\nthis.actions={polishRoughIdea,rewriteIdea};',context);
  return {context,messages,...context.actions};
}
{
  const f=fixture(async()=>({error:'anthropic-output-truncated'}));
  await f.polishRoughIdea();
  assert.equal(f.context.roughIdea,'A specific original thought');
  assert.match(f.context.roughError,/after a retry/);
  assert.equal(f.context.ideaQueue.length,0);
  assert.equal(f.context.roughBusy,false);
}
{
  const f=fixture(async()=>({text:'A complete concise post.'}));
  await f.polishRoughIdea();
  assert.equal(f.context.ideaQueue[0].text,'A complete concise post.');
  assert.equal(f.context.ideaUndo.get('new-draft'),'A specific original thought');
  assert.equal(f.context.roughIdea,'');
}
{
  const f=fixture(async()=>{throw new Error('transport failed');});
  const rec={id:'one',text:'Original post',status:'working'}; f.context.ideaQueue=[rec];
  await f.rewriteIdea(rec,'shorter');
  assert.equal(rec.text,'Original post');
  assert.equal(f.context.ideaBusy.size,0);
  assert.equal(f.context.goobiDrafting,false);
  assert.match(f.messages[0],/unchanged/);
}
for(const change of ['edit','remove','ship']) {
  let resolve;
  const f=fixture(()=>new Promise(r=>{resolve=r;}));
  const rec={id:'one',text:'Original post',status:'working'};f.context.ideaQueue=[rec];
  const work=f.rewriteIdea(rec,'shorter');
  if(change==='edit')rec.text='My newer edit';
  if(change==='remove')f.context.ideaQueue=[];
  if(change==='ship')rec.status='posted';
  resolve({text:'Late generated text'});await work;
  assert.notEqual(rec.text,'Late generated text',`late rewrite must respect ${change}`);
  assert.equal(f.context.ideaBusy.size,0);
}
console.log('✓ post composer: original retained on failure, undo on success, released busy state, stale rewrite protection');
