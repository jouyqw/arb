export function seoulDeadline(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(now);
 const get=key=>Number(parts.find(p=>p.type===key).value),year=get('year'),month=get('month'),day=get('day');
 return {year,month,nextMonth:month===12?1:month+1,days:new Date(Date.UTC(year,month,0)).getUTCDate()-day};
}
