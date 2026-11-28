import { Component, inject } from '@angular/core';
import { bootstrapApplication,DomSanitizer } from '@angular/platform-browser';
import { provideRouter,RouterOutlet } from '@angular/router';
import { MatIconRegistry } from '@angular/material/icon';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject,delay,of } from 'rxjs';
import { PreviewQuizLessonComponent } from './app/student/pages/preview-quiz-lesson/preview-quiz-lesson.component';
import { QuestionCacheService } from './app/student/services/question-cache.service';
import { QuizAnswersGateway } from './app/student/services/quiz-answers.gateway';
import { StudentService } from './app/student/services/student.service';
import { CourseDetailsService } from './app/student/services/course-details.service';
import { HomeworkAppealService } from './app/student/services/homework-appeal.service';
import { AuthService } from './app/core/services/auth/auth.service';
import { FilesService } from './app/core/services/files/files.service';
import { UsersService } from './app/core/services/users/users.service';
import { AnnouncementService } from './app/core/services/announcement/announcement.service';
import { Roles } from './app/core/model/enum/roles.enum';
import { providers,localize,lesson,progress,demoReview,demoAppeal,photo } from './demo-common';
let appeal:any = null;
const state=new URLSearchParams(location.search).get('state');
if(state==='approved'||state==='rejected')appeal=demoAppeal(state.toUpperCase());
const reviews=new BehaviorSubject({kind:'loaded',review:demoReview(appeal)});
const results=new BehaviorSubject({lesson,progress:{...progress,score:appeal?.status==='APPROVED'?22:20}});
window.addEventListener('juz-demo-review',event=>{
  const value=(event as CustomEvent<string>).detail;
  appeal={...demoAppeal(value,appeal?.text),photoUrl:appeal?.photoUrl};
  results.next({lesson,progress:{...progress,score:value==='APPROVED'?22:20}});
  reviews.next({kind:'loaded',review:demoReview(appeal)});
});
@Component({selector:'app-root',imports:[RouterOutlet],template:'<router-outlet />'})
class DemoStudentRoot {
  constructor(){void localize(inject(TranslateService),inject(MatIconRegistry),inject(DomSanitizer));}
}
bootstrapApplication(DemoStudentRoot,{providers:[
  ...providers,QuestionCacheService,QuizAnswersGateway,provideRouter([{path:'demo/:groupId',children:[{path:'results/:lessonId',component:PreviewQuizLessonComponent}]}]),
  {provide:AuthService,useValue:{getRole:()=>Roles.Student,currentUser$:of(null),isAuthenticated$:of(true),getUserId:()=> 'demo-student',getToken:()=>null}},
  {provide:UsersService,useValue:{userProfile$:of({id:'demo-student',firstname:'Айбар',lastname:'Демо'}),getUserProfile$:()=>of(null)}},
  {provide:AnnouncementService,useValue:{nonReadExists$:of(false)}},
  {provide:FilesService,useValue:{sendFilesByUploadType$:()=>of({fileUrl:photo}).pipe(delay(180))}},
  {provide:StudentService,useValue:{getStudentAnswers:()=>of([]),getStudentLesson2:()=>results}},
  {provide:CourseDetailsService,useValue:{setCurrentWeekAndMonth:()=>{},getCourseInfo$:()=>of({courseName:'Математика',groupName:'ҰБТ',month:11,year:2026}),currentCourse$:new BehaviorSubject(null)}},
  {provide:HomeworkAppealService,useValue:{getAiReviewState$:()=>reviews,createAppeal$:(_:string,__:string,body:any)=>{appeal={...demoAppeal('NEW',body.text),photoUrl:body.photoUrl};return of(appeal).pipe(delay(240));}}},
]}).catch(console.error);
