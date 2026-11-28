import { Component, inject,signal } from '@angular/core';
import { bootstrapApplication,DomSanitizer } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { MatIconRegistry } from '@angular/material/icon';
import { TranslateModule,TranslateService } from '@ngx-translate/core';
import { BehaviorSubject,delay,of } from 'rxjs';
import { Roles } from './app/core/model/enum/roles.enum';
import { AiReportComponent } from './app/shared/components/student-progress-right-modal/components/ai-report/ai-report.component';
import { StudentProgressRightModalService } from './app/shared/components/student-progress-right-modal/services/student-progress-right-modal.service';
import { TestQuestionPreviewComponent } from './app/shared/components/test-question-preview/test-question-preview.component';
import { LessonsService } from './app/core/services/lessons/lessons.service';
import { CuratorService } from './app/core/services/curator/curator.service';
import { CuratorHomeworkAppealService } from './app/core/services/curator/curator-homework-appeal.service';
import { providers,localize,lesson,progress,demoReview,demoAppeal } from './demo-common';
let appeal=demoAppeal();
const progress$=new BehaviorSubject({...progress,aiReport:{...progress.aiReport,url:null}});
let openResults=()=>{};
@Component({selector:'app-root',imports:[TranslateModule,AiReportComponent,TestQuestionPreviewComponent],
 template:`<main class="demo-curator">
 <header><img src="/assets/img/logo-new.svg" alt="JUZ40"><span>Математика</span></header>
 <section class="demo-content"><h1>№16 Үй жұмысы · Тригонометрия</h1><p>Айбар Демо</p><app-ai-report/></section>
 <app-test-question-preview [openPreviewQuestion]="open()" [lessonId]="lesson.id" groupId="demo-group"
  studentId="demo-student" [lessonName]="lesson.name" [isStudentResultByCurator]="true"
  [homeworkProgress]="$any(progress)" initialQuestionId="q7" [canReviewAppeals]="true" (closeEvent)="open.set(false)"/>
 </main>`,
 styles:[`.demo-curator{min-height:100vh;background:var(--background,#f5f6f8)}header{height:74px;background:white;border-bottom:1px solid #e4e9f1;display:flex;align-items:center;gap:25px;padding:0 38px}header img{width:85px}.demo-content{max-width:1050px;margin:52px auto;background:white;border-radius:16px;padding:36px}.demo-content h1{font-size:30px;margin-bottom:12px}`]
})
class DemoCuratorRoot {
  readonly open=signal(false);
  readonly lesson=lesson;
  readonly progress=progress;
  constructor(){
    openResults=()=>this.open.set(true);
    if(new URLSearchParams(location.search).has('review'))this.open.set(true);
    void localize(inject(TranslateService),inject(MatIconRegistry),inject(DomSanitizer));
  }
}
bootstrapApplication(DemoCuratorRoot,{providers:[
  ...providers,provideRouter([]),
  {provide:LessonsService,useValue:{getLessonInfo$:()=>of(lesson)}},
  {provide:CuratorService,useValue:{getQuizWithProgress:()=>of({lesson,progress})}},
  {provide:StudentProgressRightModalService,useValue:{progress$,role$:of(Roles.Curator),navigateToResults:()=>openResults()}},
  {provide:CuratorHomeworkAppealService,useValue:{
    getAiReview$:()=>of(demoReview(appeal)),
    approve$:(_:string,body:any)=>{appeal={...demoAppeal('APPROVED'),reviewText:body.reviewText,awardedScore:body.score};progress$.next({...progress,score:appeal.status==='APPROVED'?22:20,aiReport:{status:'READY',url:null}});return of(appeal).pipe(delay(300));},
    reject$:(_:string,text:string)=>{appeal={...demoAppeal('REJECTED'),reviewText:text};progress$.next({...progress,score:appeal.status==='APPROVED'?22:20,aiReport:{status:'READY',url:null}});return of(appeal).pipe(delay(300));},
  }},
]}).catch(console.error);
