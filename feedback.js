/* Feedback questions for embstudioau.com (PostHog survey "Mazey Blazey page feedback", type api).
   Pop-up mode: slides up once a visitor reaches the bottom of the page (index.html).
   Page mode: shows the same questions inside #feedback-inline (feedback.html).
   Answers go to PostHog as "survey sent" events, so they show under Surveys in PostHog. */
(function(){
  var SURVEY_ID="01a29245-8116-0000-a7d3-f7e45fb602c0";
  var Q={rate:"5b7146ad-31c9-498c-b947-e4a86a572725",love:"92b13e81-a65a-4d08-92d6-65fbf1e412d0",better:"6773097e-564d-46f7-a5b2-845eaae904c2"};
  var QUESTIONS=[
    {id:Q.rate,question:"How likely are you to recommend my music to a friend?"},
    {id:Q.love,question:"What did you love?"},
    {id:Q.better,question:"What could be better?"}
  ];
  var LOVES=["My voice","The beats","The lyrics","The vibe","This page"];

  // Same small saved note the main page uses (no personal info)
  var note=window.mbNote||(window.mbNote=(function(){
    var KEY="mb_note";
    function get(){try{return JSON.parse(localStorage.getItem(KEY))||{}}catch(e){return {}}}
    function set(more){try{var n=get();for(var k in more)n[k]=more[k];n.at=new Date().toISOString().slice(0,10);localStorage.setItem(KEY,JSON.stringify(n))}catch(e){}}
    return {get:get,set:set};
  })());
  function cap(name,props){try{window.posthog&&posthog.capture(name,props)}catch(e){}}
  function uuid(){try{return crypto.randomUUID()}catch(e){return "s-"+Date.now()+"-"+Math.random().toString(16).slice(2)}}
  function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}

  var css=`
.fb{position:relative;font-family:var(--body,system-ui);color:var(--ink,#EEEAE3)}
.fb-pop{position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom,0px));z-index:200;width:min(420px,calc(100% - 24px));
  transform:translate(-50%,130%);transition:transform .5s cubic-bezier(.2,.8,.2,1),opacity .4s;opacity:0}
.fb-pop.open{transform:translate(-50%,0);opacity:1}
.fb-card{position:relative;border-radius:22px;padding:18px 18px 16px;display:grid;gap:14px;
  background:linear-gradient(170deg,rgba(32,28,28,.94),rgba(16,14,14,.96));-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.10),0 0 0 1px rgba(233,229,225,.16),0 0 40px rgba(255,46,126,.14),0 24px 50px rgba(0,0,0,.7)}
.fb-inline .fb-card{background:linear-gradient(170deg,rgba(255,255,255,.06),rgba(255,255,255,.02));box-shadow:inset 0 1px 0 rgba(255,255,255,.10),0 0 0 1px rgba(233,229,225,.14),0 24px 50px rgba(0,0,0,.55)}
.fb-x{position:absolute;top:10px;right:10px;width:34px;height:34px;border-radius:50%;border:0;cursor:pointer;color:var(--c3,#B9B3AE);background:rgba(255,255,255,.05);font-size:18px;line-height:1}
.fb-x:hover{color:#fff;background:rgba(255,255,255,.1)}
.fb-step{font-family:var(--display,system-ui);font-weight:600;font-size:.68rem;letter-spacing:.24em;text-transform:uppercase;color:var(--ink-soft,#A9A39C);margin:0}
.fb-q{font-family:var(--headline,system-ui);font-weight:700;font-size:1.02rem;line-height:1.3;letter-spacing:.02em;margin:0;padding-right:34px;color:#fff}
.fb-scale{display:grid;grid-template-columns:repeat(11,1fr);gap:5px}
.fb-scale button{min-height:40px;border-radius:10px;border:0;cursor:pointer;font:inherit;font-weight:700;color:var(--c2,#E9E5E1);background:rgba(255,255,255,.06);box-shadow:inset 0 0 0 1px rgba(233,229,225,.14);transition:background .15s,transform .1s}
.fb-scale button:hover{background:rgba(255,255,255,.12)}
.fb-scale button[aria-pressed=true]{color:#fff;background:linear-gradient(180deg,#E23140,#B51D2A);box-shadow:0 0 14px rgba(217,35,50,.5)}
.fb-ends{display:flex;justify-content:space-between;font-size:.72rem;color:var(--ink-soft,#A9A39C);margin-top:-6px}
.fb-chips{display:flex;flex-wrap:wrap;gap:8px}
.fb-chips button{padding:8px 14px;border-radius:999px;border:0;cursor:pointer;font:inherit;font-weight:600;font-size:.9rem;color:var(--c2,#E9E5E1);background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(233,229,225,.2)}
.fb-chips button[aria-pressed=true]{color:#fff;background:linear-gradient(90deg,rgba(255,107,74,.35),rgba(255,46,126,.35),rgba(255,79,216,.35));box-shadow:inset 0 0 0 1px rgba(255,46,126,.7)}
.fb textarea{width:100%;min-height:84px;resize:vertical;padding:12px 14px;border-radius:14px;font:inherit;font-size:1rem;color:var(--ink,#EEEAE3);
  background:rgba(0,0,0,.45);border:1px solid rgba(233,229,225,.18);box-shadow:inset 0 2px 6px rgba(0,0,0,.5)}
.fb textarea:focus{outline:none;border-color:var(--c2,#E9E5E1)}
.fb-row{display:flex;gap:10px;align-items:center}
.fb-row .pay{flex:1;border:0;cursor:pointer}
.fb-row .pay[disabled]{opacity:.45;cursor:not-allowed}
.fb-skip{border:0;background:none;color:var(--ink-soft,#A9A39C);font:inherit;font-weight:600;cursor:pointer;padding:8px}
.fb-skip:hover{color:#fff}
.fb-thanks{font-size:1rem;margin:0}
.fb-later{position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom,0px));z-index:200;transform:translateX(-50%);width:min(420px,calc(100% - 24px));
  padding:12px 16px;border-radius:14px;text-align:center;font-size:.92rem;color:var(--ink,#EEEAE3);
  background:rgba(16,14,14,.94);box-shadow:0 0 0 1px rgba(233,229,225,.16),0 14px 30px rgba(0,0,0,.6);transition:opacity .5s}
.fb-later a{color:#fff}
.fb-gift{display:grid;gap:10px;padding-top:12px;border-top:1px solid rgba(233,229,225,.12)}
.fb-gift p{margin:0}
.fb-gift .fb-giftq{font-family:var(--display,system-ui);font-weight:700;font-size:1.05rem;color:#fff}
.fb-gift input[type=email]{width:100%;min-height:48px;padding:0 14px;border-radius:14px;font:inherit;font-size:1rem;color:var(--ink,#EEEAE3);background:rgba(0,0,0,.45);border:1px solid rgba(233,229,225,.18)}
.fb-gift input[type=email]:focus{outline:none;border-color:var(--c2,#E9E5E1)}
.fb-gift .pay{border:0;cursor:pointer;width:100%}
.fb-gift .pay[disabled]{opacity:.7;cursor:progress}
.fb-gift .fb-fine{font-size:.72rem;color:var(--ink-soft,#A9A39C)}
.fb-gift .fb-msg{font-size:.95rem;color:#fff}
.fb-gift .fb-msg.err{color:#FF9AA8}
.fb-banner{margin:0;padding:10px 12px;border-radius:14px;font-size:.92rem;line-height:1.35;color:#fff;padding-right:40px;
  background:linear-gradient(90deg,rgba(255,107,74,.22),rgba(255,46,126,.22),rgba(255,79,216,.22));box-shadow:inset 0 0 0 1px rgba(255,46,126,.45)}
.fb-banner b{font-weight:700}
.fb-mail{display:grid;gap:8px}
.fb-mail label{font-weight:600;font-size:.92rem;color:#fff}
.fb-mail input[type=email]{width:100%;min-height:48px;padding:0 14px;border-radius:14px;font:inherit;font-size:1rem;color:var(--ink,#EEEAE3);background:rgba(0,0,0,.45);border:1px solid rgba(233,229,225,.18)}
.fb-mail input[type=email]:focus{outline:none;border-color:var(--c2,#E9E5E1)}
.fb-mail .fb-fine{font-size:.72rem;color:var(--ink-soft,#A9A39C);margin:0}
.fb-mail .fb-msg{margin:0;font-size:.9rem;color:#FF9AA8}
.fb-teaser .fb-card{gap:12px}
.fb-teaser .fb-gifticon{font-size:2rem;line-height:1;margin:0}
.fb-teaser .fb-q{font-size:1.12rem}
.fb-teaser .fb-text{margin:0;font-size:.98rem;line-height:1.45;color:var(--ink,#EEEAE3)}
.fb-teaser .pay{border:0;cursor:pointer;width:100%}
.fb-teaser .fb-skip{justify-self:center}
@media (prefers-reduced-motion:reduce){.fb-pop{transition:none}}
`;
  var st=document.createElement("style");st.textContent=css;document.head.appendChild(st);


  // ---------- Secret gift: feedback + sign-up ----------
  var GIFT_ENDPOINT="https://subscribe.embstudioau.com/gift";
  var EMAIL_RE=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  // Asks the sign-up helper to unlock the gift for this address. It only ever arrives by email.
  function unlockGift(email,order){
    return fetch(GIFT_ENDPOINT,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:email,website:""})})
      .then(function(r){return r.json().catch(function(){return {ok:false}})})
      .then(function(d){
        if(d&&d.ok){
          note.set({signed_up:true,gift:"unlocked"});
          if(d.joined) cap("newsletter_signup",{already:false,where:"gift_step"});
          cap("gift_unlocked",{order:order,result:d.gift||"sent"});
        }
        return d||{ok:false};
      })
      .catch(function(){return {ok:false}});
  }
  window.mbUnlockGift=unlockGift;
  function giftStep(slot,started){
    var box=el("div","fb-gift"); slot.appendChild(box);
    function success(d){
      box.textContent="";
      box.appendChild(el("p","fb-giftq",d.gift==="already"?"You've already unlocked your gift.":"Your surprise gift is on its way!"));
      box.appendChild(el("p","",d.gift==="already"?"Check your inbox for the email from me.":"Check your inbox in a minute or two. It's from Mazey Blazey."));
    }
    // The email form, used first time round and again if an unlock didn't go through
    function form(prefill,errText){
      box.textContent="";
      var msg=el("p","fb-msg"); msg.setAttribute("role","status");
      if(errText){msg.className="fb-msg err";msg.textContent=errText}
      else{
        box.appendChild(el("p","fb-giftq","One more step unlocks a surprise gift from me."));
        box.appendChild(el("p","","Join my list and it's yours."));
      }
      var f=el("form");f.noValidate=true;f.style.cssText="display:grid;gap:10px";
      var inp=el("input");inp.type="email";inp.placeholder="Your email address";inp.autocomplete="email";inp.setAttribute("aria-label","Your email address");inp.value=prefill||"";
      var b=el("button","pay",errText?"Try again":"Unlock my gift");b.type="submit";
      f.appendChild(inp);f.appendChild(b);
      if(errText)box.appendChild(msg);
      box.appendChild(f);
      if(!errText)box.appendChild(msg);
      box.appendChild(el("p","fb-fine","By joining, you're happy to get emails from me. You can leave any time with the link at the bottom of each one."));
      f.addEventListener("submit",function(e){
        e.preventDefault(); var em=inp.value.trim();
        if(!EMAIL_RE.test(em)){msg.className="fb-msg err";msg.textContent="Please check your email address.";inp.focus();return}
        b.disabled=true;b.textContent="Unlocking...";msg.textContent="";
        unlockGift(em,errText?"retry":"feedback_first").then(function(d){if(d.ok)success(d);else{b.disabled=false;b.textContent="Try again";msg.className="fb-msg err";msg.textContent=d.error==="bad_email"?"Please check your email address.":"Sorry, that didn't work. Please try again in a minute."}});
      });
    }
    function auto(email,promise){
      box.appendChild(el("p","fb-msg","Unlocking your surprise gift..."));
      promise.then(function(d){
        if(d.ok) success(d);
        else form(email,d.error==="bad_email"?"Please check your email address.":"Sorry, that didn't work. Please try again in a minute.");
      });
    }
    if(started){ auto(started.email,started.promise); return; } // they typed their email with the last question
    if(window.mbEmailThisVisit){ // signed up earlier in this visit
      auto(window.mbEmailThisVisit,unlockGift(window.mbEmailThisVisit,"signup_first"));
      return;
    }
    form("",null);
  }

  function build(mode,host){
    var answers={}, sub=uuid(), step=0, sentAny=false, finished=false, unlocking=null;
    var wrap=el("div","fb "+(mode==="popup"?"fb-pop":"fb-inline"));
    if(mode==="popup"){wrap.setAttribute("role","dialog");wrap.setAttribute("aria-label","Quick feedback")}
    var card=el("div","fb-card"); wrap.appendChild(card);
    function send(completed){
      var props={$survey_id:SURVEY_ID,$survey_submission_id:sub,$survey_completed:completed,
        $survey_questions:QUESTIONS.map(function(q){return {id:q.id,question:q.question}})};
      for(var k in answers) props["$survey_response_"+k]=answers[k];
      cap("survey sent",props); sentAny=true;
    }
    function close(){
      if(mode!=="popup") return;
      if(!finished){
        cap("feedback_closed",{step:step+1,page:location.pathname});
        if(!sentAny) cap("survey dismissed",{$survey_id:SURVEY_ID});
        note.set({feedback:"closed"});
        var later=el("div","fb-later");
        later.appendChild(document.createTextNode("No worries. You can leave feedback anytime from the link at the bottom of the page "));
        var a=el("a","","↓");a.href="#page-end";a.setAttribute("aria-label","Go to the feedback link");later.appendChild(a);
        document.body.appendChild(later);
        setTimeout(function(){later.style.opacity="0";setTimeout(function(){later.remove()},600)},6000);
      }
      wrap.classList.remove("open"); setTimeout(function(){wrap.remove()},600);
    }
    function header(){
      card.textContent="";
      if(mode==="popup"){var x=el("button","fb-x","×");x.type="button";x.setAttribute("aria-label","Close");x.addEventListener("click",close);card.appendChild(x)}
      card.appendChild(el("p","fb-step",finished?"Thank you":("Quick feedback · "+(step+1)+" of 3")));
      if(!finished&&note.get().gift!=="unlocked"){
        var bn=el("p","fb-banner");bn.appendChild(document.createTextNode("🎁 "));
        bn.appendChild(el("b","","Unlock a surprise gift from me."));
        bn.appendChild(document.createTextNode(" Answer these 3 quick questions and join my email list."));
        card.appendChild(bn);
      }
    }
    function buttons(canNext,onNext,label,skippable){
      var row=el("div","fb-row");
      if(skippable){var s=el("button","fb-skip","Skip");s.type="button";s.addEventListener("click",function(){onNext(true)});row.appendChild(s)}
      var n=el("button","pay",label||"Next");n.type="button";n.disabled=!canNext();n.addEventListener("click",function(){onNext(false)});
      row.appendChild(n); card.appendChild(row); return n;
    }
    function render(){
      header();
      if(step===0){
        card.appendChild(el("p","fb-q",QUESTIONS[0].question));
        var sc=el("div","fb-scale"); sc.setAttribute("role","group"); sc.setAttribute("aria-label","0 to 10");
        var next;
        for(var i=0;i<=10;i++)(function(v){
          var b=el("button","",String(v));b.type="button";b.setAttribute("aria-pressed",answers[Q.rate]===v?"true":"false");
          b.addEventListener("click",function(){answers[Q.rate]=v;[].forEach.call(sc.children,function(c){c.setAttribute("aria-pressed",c===b?"true":"false")});next.disabled=false});
          sc.appendChild(b);
        })(i);
        card.appendChild(sc);
        var ends=el("div","fb-ends");ends.appendChild(el("span","","Not likely"));ends.appendChild(el("span","","Very likely"));card.appendChild(ends);
        next=buttons(function(){return answers[Q.rate]!=null},function(){send(false);step=1;render()});
      }else if(step===1){
        card.appendChild(el("p","fb-q",QUESTIONS[1].question));
        var picked=answers[Q.love]?answers[Q.love].slice():[];
        var ch=el("div","fb-chips");
        LOVES.forEach(function(c){
          var b=el("button","",c);b.type="button";b.setAttribute("aria-pressed",picked.indexOf(c)>-1?"true":"false");
          b.addEventListener("click",function(){var i=picked.indexOf(c);if(i>-1)picked.splice(i,1);else picked.push(c);b.setAttribute("aria-pressed",i>-1?"false":"true")});
          ch.appendChild(b);
        });
        card.appendChild(ch);
        buttons(function(){return true},function(skip){if(!skip&&picked.length)answers[Q.love]=picked;else delete answers[Q.love];send(false);step=2;render()},"Next",true);
      }else if(step===2){
        card.appendChild(el("p","fb-q",QUESTIONS[2].question));
        var ta=el("textarea");ta.placeholder="Anything at all, big or small";ta.maxLength=1000;ta.value=answers[Q.better]||"";ta.setAttribute("aria-label",QUESTIONS[2].question);
        card.appendChild(ta);
        var inp=null, emsg=null;
        if(!window.mbEmailThisVisit&&note.get().gift!=="unlocked"){
          var mail=el("div","fb-mail");
          var lb=el("label","","Your email, to join my list and get your gift");
          inp=el("input");inp.type="email";inp.id="fb-email-"+mode;inp.placeholder="Your email address";inp.autocomplete="email";lb.htmlFor=inp.id;
          emsg=el("p","fb-msg");emsg.setAttribute("role","status");
          mail.appendChild(lb);mail.appendChild(inp);mail.appendChild(emsg);
          mail.appendChild(el("p","fb-fine","By joining, you're happy to get emails from me. You can leave any time with the link at the bottom of each one."));
          card.appendChild(mail);
        }
        var go=function(skip){
          var em=inp?inp.value.trim():"";
          if(em&&!EMAIL_RE.test(em)){emsg.textContent="Please check your email address.";inp.focus();return}
          var t=ta.value.trim(); if(!skip&&t)answers[Q.better]=t; else delete answers[Q.better];
          send(true); finished=true; note.set({feedback:"done"});
          cap("feedback_done",{page:location.pathname,score:answers[Q.rate],with_email:!!em});
          try{window.dispatchEvent(new CustomEvent("mb:feedback-done",{detail:{wrap:wrap,card:card}}))}catch(e){}
          if(em){window.mbEmailThisVisit=em;unlocking={email:em,promise:unlockGift(em,"together")}}
          step=3; render();
        };
        buttons(function(){return true},go,inp?"Send and unlock my gift":"Send",false);
      }else{
        card.appendChild(el("p","fb-q","Thank you, this really helps me."));
        card.appendChild(el("p","fb-thanks","I read every answer."));
        var slot=el("div","fb-after");card.appendChild(slot); giftStep(slot,unlocking);
        if(mode==="popup"){var d=el("button","fb-skip","Close");d.type="button";d.addEventListener("click",close);card.appendChild(d)}
      }
    }
    render();
    host.appendChild(wrap);
    cap("feedback_shown",{page:location.pathname,mode:mode});
    cap("survey shown",{$survey_id:SURVEY_ID});
    if(mode==="popup") requestAnimationFrame(function(){requestAnimationFrame(function(){wrap.classList.add("open")})});
    return wrap;
  }

  // Lets the sign-up box open the questions straight away ("Share quick feedback")
  var openPop=null;
  var teaser=null;
  function closeTeaser(){ if(!teaser) return; var t=teaser; teaser=null; t.classList.remove("open"); setTimeout(function(){t.remove()},600); }
  window.mbOpenFeedback=function(){ closeTeaser(); if(openPop&&document.body.contains(openPop)) return; openPop=build("popup",document.body); };

  // Gift invite: a few seconds after someone has listened to some music, tell them about the surprise gift
  function giftWaiting(){ var n=note.get(); return n.gift!=="unlocked"&&n.feedback!=="done"; }
  // "Maybe later" or × hides the invite for a week
  function teaserResting(){ var t=note.get().teaser_closed; return !!t&&(Date.now()-Date.parse(t))<7*864e5; }
  function showTeaser(){
    if(teaser||(openPop&&document.body.contains(openPop))||!giftWaiting()||teaserResting()) return;
    var wrap=el("div","fb fb-pop fb-teaser"); wrap.setAttribute("role","dialog"); wrap.setAttribute("aria-label","Surprise gift");
    var card=el("div","fb-card"); wrap.appendChild(card);
    var x=el("button","fb-x","×");x.type="button";x.setAttribute("aria-label","Close");card.appendChild(x);
    card.appendChild(el("p","fb-gifticon","🎁"));
    card.appendChild(el("p","fb-q","A surprise gift is waiting for you"));
    card.appendChild(el("p","fb-text","Answer 3 quick questions about my music and join my email list, and I'll send you a free gift. It takes under a minute."));
    var go=el("button","pay","Get my gift");go.type="button";card.appendChild(go);
    var later=el("button","fb-skip","Maybe later");later.type="button";card.appendChild(later);
    function dismiss(how){ cap("gift_invite_closed",{how:how}); note.set({teaser_closed:new Date().toISOString().slice(0,10)}); closeTeaser(); }
    x.addEventListener("click",function(){dismiss("x")});
    later.addEventListener("click",function(){dismiss("later")});
    go.addEventListener("click",function(){ cap("gift_invite_click",{}); window.mbOpenFeedback(); });
    document.body.appendChild(wrap); teaser=wrap;
    cap("gift_invite_shown",{page:location.pathname});
    requestAnimationFrame(function(){requestAnimationFrame(function(){wrap.classList.add("open")})});
  }

  var inline=document.getElementById("feedback-inline");
  if(inline){ build("inline",inline); return; }

  var TEASER_DELAY=8000;
  // On the main page both pop-ups wait until some music has been heard (index.html sends "mb:heard")
  function afterMusic(fn){ if(window.mbHeard) fn(); else window.addEventListener("mb:heard",fn,{once:true}); }
  if(giftWaiting()&&!teaserResting()) afterMusic(function(){ setTimeout(showTeaser,TEASER_DELAY); });

  // Pop-up mode: once per visit, only for people who reach the bottom and haven't closed or answered it before
  var end=document.getElementById("page-end");
  if(!end||!("IntersectionObserver" in window)) return;
  var n=note.get(); if(n.feedback==="closed"||n.feedback==="done") return;
  var io=new IntersectionObserver(function(es){
    if(es.some(function(e){return e.isIntersecting})){io.disconnect();setTimeout(function(){var m=note.get();if(m.feedback!=="closed"&&m.feedback!=="done")window.mbOpenFeedback()},800)}
  });
  afterMusic(function(){ io.observe(end); });
})();
