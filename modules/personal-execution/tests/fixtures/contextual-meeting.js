// User-provided regression transcript; no saved workspace records or credentials.
export const transcript=`Deon: We need to complete the ChronoSync integration before December 30. Hazel, can you take responsibility for implementing the Jira integration by December 25?

Hazel: Yes, I'll handle the Jira integration.

Deon: Aahana, please complete the daily contribution dashboard by December 27 and ensure that employee contributions are grouped by functional outcomes.

Aahana: Sure, I'll get that done.

Hazel: Deon, can you work on the Project Drift Detector and establish a version-controlled baseline of the original client requirements by December 28?

Deon: Yes, I'll take care of both.

Aahana: Hazel, could you also implement the Loom integration by December 26?

Hazel: I already have the Jira integration. Can we delegate the Loom integration to Deon instead?

Deon: That's fine. I'll handle the Loom integration by December 26.

Aahana: Perfect. Also, Hazel, let's move your Jira integration deadline from December 25 to December 29 because the backend configuration is still pending.

Hazel: That works for me.

Deon: Aahana, please test the integration between the daily contribution dashboard and the Deadline Impact Engine.

Aahana: I'll take responsibility for that.

Hazel: We could potentially redesign the entire dashboard sometime next month, but let's not commit to that right now.

Deon: Agreed. Let's focus on our existing responsibilities and review everyone's progress in the next meeting.`;
export const members=['Hazel','Aahana','Deon'].map(name=>({accountId:`fixture:${name.toLowerCase()}`,name,projectIds:['fixture'],active:true}));
export const meeting={meetingId:'semantic-regression',title:'Regression fixture',date:'2026-12-22',projectId:'fixture',participants:members.map(member=>member.name),sourceReference:'Regression fixture',transcript};
