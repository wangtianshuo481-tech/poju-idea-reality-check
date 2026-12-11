import {KIND,type TeacherReview} from '../../unified/domain';

// All receivers start from an authorized hand-in. The join never grants visibility to an unrelated review.
export const teacherReviewJoin=`LEFT JOIN u_records r ON r.kind='${KIND.teacherReview}' AND r.state='returned' AND r.deleted_at IS NULL
 AND r.owner=json_extract(h.data,'$.to') AND r.owner<>h.owner AND r.parent_id=json_extract(h.data,'$.versionId')
 AND json_extract(r.data,'$.learnerOwner')=h.owner AND json_extract(r.data,'$.handinId')=h.id
 AND json_extract(r.data,'$.attemptId')=json_extract(h.data,'$.attemptId')`;

export type JoinedTeacherReview={reviewId:string|null;reviewData:string|null};
export type StoredTeacherReview=Omit<TeacherReview,'id'>&{learnerOwner:string;handinId:string;attemptId:string};

export function teacherReviewView(row:JoinedTeacherReview):TeacherReview|null{
 if(!row.reviewId||!row.reviewData)return null;
 const {field,comment,returnedAt}=JSON.parse(row.reviewData) as StoredTeacherReview;
 return {id:row.reviewId,field,comment,returnedAt};
}
