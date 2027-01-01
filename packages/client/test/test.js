import assert from 'assert';
import { OpenReviewClient, Tools } from '../src/index.js';

describe('OpenReview Client', function () {
  this.beforeAll(async function () {
    this.superUser = 'OpenReview.net';
    this.strongPassword = 'Or$3cur3P@ssw0rd';
    // The API requires a date of birth and rejects anyone below the minimum age
    this.dob = Date.UTC(1990, 0, 1);
    this.superClient = new OpenReviewClient('http://localhost:3001');
    await this.superClient.resetPassword(this.superUser, this.strongPassword);

    const data = await this.superClient.connect({
      username: this.superUser,
      password: this.strongPassword
    });
    assert.equal(!!data.token, true);
    assert.equal(!!data.user, true);
    assert.equal(data.error, null);
  });

  it('should register a new user', async function () {
    const { status, error } = await this.superClient.registerUser({
      email: 'new_user@email.com',
      fullname: 'New User',
      last: 'User',
      password: this.strongPassword,
      dob: this.dob
    });
    assert.equal(status, 'ok');
    assert.equal(error, null);
  });

  it('should search profiles', async function () {
    const { status, error } = await this.superClient.registerUser({
      email: 'searchable_user@email.com',
      fullname: 'Searchable User',
      password: this.strongPassword,
      dob: this.dob
    });
    assert.equal(status, 'ok');
    assert.equal(error, null);

    const emailData = await this.superClient.searchProfiles({
      emails: [ 'searchable_user@email.com' ]
    });
    assert.equal(emailData.profiles.length === 1, true);
    assert.ok(emailData.count >= 1);
    assert.equal(emailData.error, null);
    const profileId = emailData.profiles[0].id;

    const termData = await this.superClient.searchProfiles({ term: 'Searchable' });
    assert.equal(termData.profiles.length === 1, true);
    assert.ok(termData.count >= 1);
    assert.equal(termData.error, null);

    const tildeData = await this.superClient.searchProfiles({
      ids: [ profileId ]
    });
    assert.equal(tildeData.profiles.length === 1, true);
    assert.ok(tildeData.count >= 1);
    assert.equal(tildeData.error, null);
  });

  it('should POST and GET an Invitation', async function () {
    let res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      signatures: [ this.superUser ],
      invitation: {
        id: `${this.superUser}/-/Edit`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ this.superUser ],
        readers: [ this.superUser ],
        edit: true
      }
    });
    assert.equal(res.error, null);
    assert.equal(res.edit.invitation.id, `${this.superUser}/-/Edit`);
    assert.equal(res.edit.invitation.writers[0], this.superUser);
    assert.equal(res.edit.invitation.readers[0], this.superUser);
    assert.equal(res.edit.invitation.invitees[0], this.superUser);
    assert.equal(res.edit.invitation.signatures[0], this.superUser);
    assert.equal(res.edit.invitation.edit, true);

    res = await this.superClient.getAllInvitations({
      id: `${this.superUser}/-/Edit`
    });
    assert.equal(res.error, null);
    assert.equal(res.invitations.length, 1);
    assert.equal(res.invitations[0].id, `${this.superUser}/-/Edit`);
    assert.equal(res.count, 1);
  });

  it('should POST and GET a Group', async function () {
    let res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      signatures: [ this.superUser ],
      invitation: {
        id: `${this.superUser}/-/Edit`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ this.superUser ],
        readers: [ this.superUser ],
        edit: true
      }
    });
    assert.equal(res.error, null);

    res = await this.superClient.postGroupEdit({
      invitation: `${this.superUser}/-/Edit`,
      signatures: [ this.superUser ],
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      group: {
        id: `${this.superUser}/Test_Group`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        readers: [ this.superUser ],
        members: [ this.superUser ],
        signatories: [ this.superUser ]
      }
    });
    assert.equal(res.error, null);

    res = await this.superClient.getAllGroups({
      id: `${this.superUser}/Test_Group`
    });
    assert.equal(res.error, null);
    assert.equal(res.groups.length, 1);
    assert.equal(res.groups[0].id, `${this.superUser}/Test_Group`);
    assert.equal(res.count, 1);

    const newMember = 'a_user@email.com';
    res = await this.superClient.addMembersToGroup(`${this.superUser}/Test_Group`, [ newMember ]);
    assert.equal(res.error, null);

    res = await this.superClient.getAllGroups({
      id: `${this.superUser}/Test_Group`
    });
    assert.equal(res.error, null);
    assert.equal(res.groups.length, 1);
    assert.equal(res.groups[0].id, `${this.superUser}/Test_Group`);
    assert.equal(res.count, 1);
    assert.equal(res.groups[0].members.length, 2);
    assert.equal(res.groups[0].members[1], newMember);

    res = await this.superClient.removeMembersFromGroup(`${this.superUser}/Test_Group`, [ newMember ]);

    res = await this.superClient.getAllGroups({
      id: `${this.superUser}/Test_Group`
    });
    assert.equal(res.error, null);
    assert.equal(res.groups.length, 1);
    assert.equal(res.groups[0].id, `${this.superUser}/Test_Group`);
    assert.equal(res.count, 1);
    assert.equal(res.groups[0].members.length, 1);

    res = await this.superClient.deleteGroup(`${this.superUser}/Test_Group`);
    assert.equal(res.error, null);

    res = await this.superClient.getGroups({
      id: `${this.superUser}/Test_Group`
    });
    assert.notEqual(res.error, null);
    assert.equal(res.error.message, `Group Not Found: ${this.superUser}/Test_Group`);
    assert.equal(res.groups.length, 0);
    assert.equal(res.count, 0);
  });

  it('should POST and GET a Note', async function () {
    let res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      signatures: [ this.superUser ],
      invitation: {
        id: `${this.superUser}/-/Edit`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ this.superUser ],
        readers: [ this.superUser ],
        edit: true
      }
    });
    assert.equal(res.error, null);

    res = await this.superClient.postNoteEdit({
      writers: [ this.superUser ],
      readers: [ 'everyone' ],
      signatures: [ this.superUser ],
      invitation: `${this.superUser}/-/Edit`,
      note: {
        signatures: [ this.superUser ],
        readers: [ 'everyone' ],
        writers: [ this.superUser ],
        content: {
          title: {
            value: 'this is a title'
          }
        }
      }
    });
    assert.equal(res.error, null);
    assert.equal(!!res.edit.note.id, true);
    const noteId = res.edit.note.id;

    res = await this.superClient.getNotes({
      id: noteId
    });
    assert.equal(res.error, null);
    assert.equal(res.notes.length, 1);
    assert.equal(res.notes[0].id, noteId);
    assert.equal(res.count, 1);

    res = await this.superClient.getAllNotes({
      invitation: `${this.superUser}/-/Edit`,
    });
    assert.equal(res.error, null);
    assert.equal(res.notes.length, 1);
    assert.equal(res.notes[0].id, noteId);
    assert.equal(res.count, 1);

    res = await this.superClient.searchNotes({
      term: 'this is a title'
    });
    assert.equal(res.error, null);
    assert.equal(res.notes.length, 1);
    assert.equal(res.notes[0].id, noteId);
  });

  it('should POST and GET a Edges', async function () {
    let res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      signatures: [ this.superUser ],
      invitation: {
        id: `${this.superUser}/-/Edit`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ this.superUser ],
        readers: [ this.superUser ],
        edit: true
      }
    });
    assert.equal(res.error, null);

    res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ 'everyone' ],
      signatures: [ this.superUser ],
      invitations: `${this.superUser}/-/Edit`,
      invitation: {
        id: `${this.superUser}/-/Edges`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ '~' ],
        readers: [ 'everyone' ],
        edge: {
          readers: [ 'everyone' ],
          signatures: { param: { regex: '.+' } },
          writers: { param: { regex: '.*' } },
          head: { param: { type: 'group' } },
          tail: { param: { type: 'group' } },
          label: { param: { regex: '.*' } },
          weight: { param: { minimum: 0 } }
        }
      }
    });
    assert.equal(res.error, null);

    res = await this.superClient.postEdge({
      invitation: `${this.superUser}/-/Edges`,
      writers: [ this.superUser ],
      readers: [ 'everyone' ],
      signatures: [ this.superUser ],
      head: this.superUser,
      tail: this.superUser,
      label: 'test 1',
      weight: 1
    });
    assert.equal(res.error, null);

    res = await this.superClient.postEdges([
      {
        invitation: `${this.superUser}/-/Edges`,
        writers: [ this.superUser ],
        readers: [ 'everyone' ],
        signatures: [ this.superUser ],
        head: this.superUser,
        tail: this.superUser,
        label: 'test 2',
        weight: 1
      },
      {
        invitation: `${this.superUser}/-/Edges`,
        writers: [ this.superUser ],
        readers: [ 'everyone' ],
        signatures: [ this.superUser ],
        head: this.superUser,
        tail: this.superUser,
        label: 'test 3',
        weight: 1
      }
    ]);
    assert.equal(res.error, null);

    res = await this.superClient.getAllEdges({
      head: this.superUser
    });
    assert.equal(res.error, null);
    assert.equal(res.edges.length, 3);
    assert.equal(res.count, 3);

    res = await this.superClient.getEdges({
      invitation: `${this.superUser}/-/Edges`,
      groupBy: 'id'
    });
    assert.equal(res.error, null);
    assert.equal(res.groupedEdges.length, 3);

    res = await this.superClient.getEdgesCount({
      head: this.superUser
    });
    assert.equal(res.error, null);
    assert.equal(res.count, 3);

    res = await this.superClient.deleteEdges({
      invitation: `${this.superUser}/-/Edges`
    });
    assert.equal(res.error, null);
    assert.equal(res.status, 'ok');

    res = await this.superClient.getEdgesCount({
      invitation: `${this.superUser}/-/Edges`
    });
    assert.equal(res.error, null);
    assert.equal(res.count, 0);
  });

  it('should PUT and GET an attachment', async function () {
    let res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      signatures: [ this.superUser ],
      invitation: {
        id: `${this.superUser}/-/Edit`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ this.superUser ],
        readers: [ this.superUser ],
        edit: true
      }
    });
    assert.equal(res.error, null);

    res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ 'everyone' ],
      signatures: [ this.superUser ],
      invitations: `${this.superUser}/-/Edit`,
      invitation: {
        id: `${this.superUser}/-/Submission`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ '~' ],
        readers: [ 'everyone' ],
        edit: {
          readers: [ 'everyone' ],
          signatures: { param: { regex: '.+' } },
          writers: { param: { regex: '.*' } },
          note: {
            readers: [ 'everyone' ],
            signatures: { param: { regex: '.+' } },
            writers: { param: { regex: '.*' } },
            content: {
              title: {
                value: {
                  param: {
                    type: 'string',
                    regex: '.+'
                  }
                }
              },
              pdf: {
                value: {
                  param: {
                    optional: true,
                    type: 'file',
                    maxSize: 0.1,
                    extensions: [ 'pdf' ]
                  }
                }
              }
            }
          }
        }
      }
    });
    assert.equal(res.error, null);

    res = await this.superClient.putAttachment('./test/dummy.pdf', `${this.superUser}/-/Submission`, 'pdf');
    assert.equal(res.error, null);
    const url = res.url;

    res = await this.superClient.postNoteEdit({
      writers: [ this.superUser ],
      readers: [ 'everyone' ],
      signatures: [ this.superUser ],
      invitation: `${this.superUser}/-/Edit`,
      note: {
        signatures: [ this.superUser ],
        readers: [ 'everyone' ],
        writers: [ this.superUser ],
        content: {
          title: {
            value: 'this is a title'
          },
          pdf: {
            value: url
          }
        }
      }
    });
    assert.equal(res.error, null);
    assert.equal(!!res.edit.note.id, true);
    const noteId = res.edit.note.id;

    res = await this.superClient.getNotes({
      id: noteId
    });
    assert.equal(res.error, null);
    assert.equal(res.notes.length, 1);
    assert.equal(res.notes[0].id, noteId);
    assert.equal(res.count, 1);

    res = await this.superClient.getAttachment({ noteId, fieldName: 'pdf' }, './test/destination.pdf');
    assert.equal(res.error, null);
  });

  it('should GET next tilde username', async function () {
    let res = await this.superClient.getTildeUsername('OpenReview', 'User');
    assert.equal(res.error, null);
    assert.equal(res.username, '~OpenReview_User1');
  });

  it('should POST and GET a message', async function () {
    let res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      signatures: [ this.superUser ],
      invitation: {
        id: `${this.superUser}/-/Edit`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ this.superUser ],
        readers: [ this.superUser ],
        edit: true
      }
    });
    assert.equal(res.error, null);

    const recipient = 'recipient@email.com';
    res = await this.superClient.postGroupEdit({
      invitation: `${this.superUser}/-/Edit`,
      signatures: [ this.superUser ],
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      group: {
        id: `${this.superUser}/Message_Group`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        readers: [ this.superUser ],
        members: [ recipient ],
        signatories: [ this.superUser ]
      }
    });
    assert.equal(res.error, null);

    res = await this.superClient.postMessage({
      invitation: `${this.superUser}/-/Edit`,
      signature: this.superUser,
      subject: 'test',
      groups: [ `${this.superUser}/Message_Group` ],
      message: 'test message'
    });
    assert.equal(res.error, null);
    assert.equal(res.groups.length, 1);
    assert.equal(res.groups[0], `${this.superUser}/Message_Group`);

    res = await this.superClient.getMessages({
      subject: 'test'
    });
    assert.equal(res.error, null);
    assert.equal(res.messages.length, 1);

    const recipient2 = 'recipient2@email.com';
    res = await this.superClient.postMessage({
      invitation: `${this.superUser}/-/Edit`,
      signature: this.superUser,
      subject: 'test 2',
      groups: [ recipient2 ],
      message: 'test message 2'
    });
    assert.equal(res.error, null);
    assert.equal(res.groups.length, 1);
    assert.equal(res.groups[0], recipient2);

    res = await this.superClient.getMessages({
      subject: 'test 2'
    });
    assert.equal(res.error, null);
    assert.equal(res.messages.length, 1);
  });

  it('should compute the venue from venueid and decision', async function () {
    let res = this.superClient.tools.decisionToVenue('ICLR.cc/2023/Conference', 'Accept');
    assert.equal(res, 'ICLR.cc/2023/Conference');

    res = this.superClient.tools.decisionToVenue('ICLR.cc/2023/Conference', 'Reject');
    assert.equal(res, 'Submitted to ICLR.cc/2023/Conference');
  });

  it('should get preferred name from a profile', async function () {
    let fakeProfile = {
      content: {
        names: [
          {
            fullname: 'First Middle Last',
            username: '~First_Middle_Last1',
            preferred: false
          },
          {
            fullname: 'AnotherFirst AnotherMiddle AnotherLast',
            username: '~AnotherFirst_AnotherMiddle_AnotherLast1',
            preferred: true
          }
        ]
      }
    };

    let res = Tools.getPreferredName(fakeProfile);
    assert.equal(res, 'AnotherFirst AnotherMiddle AnotherLast');

  });

  it('should require query parameters to GET profiles', async function () {
    let res = await this.superClient.getProfiles();
    assert.equal(res.error.message, 'Profile query parameters are required');
    assert.deepStrictEqual(res.profiles, []);
  });

  it('should GET the profile the token belongs to', async function () {
    let res = await this.superClient.getProfiles({ id: '~Super_User1' });
    assert.equal(res.error, null);
    assert.equal(res.profiles[0].id, '~Super_User1');
  });

  it('should connect using a token', async function () {
    let res = await this.superClient.connect({ token: this.superClient.token });
    assert.equal(res.error, null);
    assert.equal(res.token, this.superClient.token);
    assert.equal(res.user.id, '~Super_User1');
  });

  it('should moderate a Profile', async function () {
    const { status, error } = await this.superClient.registerUser({
      email: 'moderated_profile@email.com',
      fullname: 'Moderate User',
      password: this.strongPassword,
      dob: this.dob
    });
    assert.equal(status, 'ok');
    assert.equal(error, null);

    const emailData = await this.superClient.searchProfiles({
      emails: [ 'moderated_profile@email.com' ]
    });
    assert.equal(emailData.profiles.length === 1, true);
    assert.ok(emailData.count >= 1);
    assert.equal(emailData.error, null);
    const profileId = emailData.profiles[0].id;

    const { error: blockError } = await this.superClient.moderateProfile({
      profileId: profileId,
      decision: 'block'
    });
    assert.equal(blockError, null);

    let { profiles, error: profileError } = await this.superClient.getProfiles({
      id: profileId,
      withBlocked: true
    });
    assert.equal(profileError, null);
    assert.equal(profiles[0].state, 'Blocked');

    const { error: UnblockError } = await this.superClient.moderateProfile({
      profileId: profileId,
      decision: 'unblock'
    });
    assert.equal(UnblockError, null);

    ({ profiles, error: profileError } = await this.superClient.getProfiles({
      id: profileId,
      withBlocked: true
    }));
    assert.equal(profileError, null);
    assert.equal(profiles[0].state, 'Inactive');
  });

  it('should throw errors when setting throwErrors to true', async function () {
    this.superClient.throwErrors = true;
    let res;

    try {
      res = await this.superClient.getAllGroups({
        id: `${this.superUser}/Test_Group`
      });
    } catch (error) {
      assert.equal(error.name, 'NotFoundError');
      assert.equal(error.message, `Group Not Found: ${this.superUser}/Test_Group`);
      assert.equal(error.status, 404);
    }

    try {
      res = await this.superClient.getAllNotes({
        id: 'non_existent_note_id'
      });
    } catch (error) {
      assert.equal(error.name, 'NotFoundError');
      assert.equal(error.message, 'The Note non_existent_note_id was not found');
      assert.equal(error.status, 404);
    }

    res = await this.superClient.postInvitationEdit({
      writers: [ this.superUser ],
      readers: [ this.superUser ],
      signatures: [ this.superUser ],
      invitation: {
        id: `${this.superUser}/-/Edit`,
        signatures: [ this.superUser ],
        writers: [ this.superUser ],
        invitees: [ this.superUser ],
        readers: [ this.superUser ],
        edit: true
      }
    });
    assert.equal(res.error, null);

    try {
      res = await this.superClient.postNoteEdit({
        writers: [ this.superUser ],
        readers: [ 'everyone' ],
        signatures: [ this.superUser ],
        invitation: `${this.superUser}/-/Edit`,
        note: {
          signatures: [ this.superUser ],
          readers: [ 'everyone' ],
          invalidField: 'invalid',
          writers: [ this.superUser ],
          content: {
            title: {
              value: 'this is a title',
              invalidField: 'invalid'
            }
          }
        }
      });
    } catch (error) {
      assert.equal(error.name, 'AdditionalPropertiesError');
      assert.equal(error.message, 'The property invalidField must NOT be present');
    }

    this.throwErrors = false;
  });

  it('should test prettyId', async function () {
    let res = Tools.prettyId('ICLR.cc/2023/Conference');
    assert.equal(res, 'ICLR 2023 Conference');

    res = Tools.prettyId('ICLR.cc/2023/Conference/-/Blind_Submission');
    assert.equal(res, 'ICLR 2023 Conference Blind Submission');

    res = Tools.prettyId('ICLR.cc/2023/Conference/-/Revision');
    assert.equal(res, 'ICLR 2023 Conference Revision');

    res = Tools.prettyId('ICLR.cc/2023/Conference/-/Meta_Review', true);
    assert.equal(res, 'Meta Review');

    res = Tools.prettyId('');
    assert.equal(res, '');
  });

  it('should calculate conflicts between profiles', async function () {
    let { status, error } = await this.superClient.registerUser({
      email: 'conflict_user_one@fb.com',
      fullname: 'Conflict User One',
      password: this.strongPassword,
      dob: this.dob
    });
    assert.equal(status, 'ok');
    assert.equal(error, null);

    let emailData = await this.superClient.searchProfiles({
      emails: [ 'conflict_user_one@fb.com' ]
    });
    assert.equal(emailData.profiles.length === 1, true);
    assert.ok(emailData.count >= 1);
    assert.equal(emailData.error, null);
    const profileId1 = emailData.profiles[0].id;

    ({ status, error } = await this.superClient.registerUser({
      email: 'conflict_user_two@facebook.com',
      fullname: 'Conflict User Two',
      password: this.strongPassword,
      dob: this.dob
    }));
    assert.equal(status, 'ok');
    assert.equal(error, null);

    emailData = await this.superClient.searchProfiles({
      emails: [ 'conflict_user_two@facebook.com' ]
    });
    assert.equal(emailData.profiles.length === 1, true);
    assert.ok(emailData.count >= 1);
    assert.equal(emailData.error, null);
    const profileId2 = emailData.profiles[0].id;

    const { profiles: [ profile1 ] } = await this.superClient.getProfiles({ id: profileId1 });
    const { profiles: [ profile2 ] } = await this.superClient.getProfiles({ id: profileId2 });

    let conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile2);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0], 'facebook.com');

    // add a relation to the profile
    profile1.content.relations = [
      {
        "name": "Conflict User Two",
        "relation": "Coauthor",
        "start": null,
        "end": null,
        "username": profileId2
      }
    ]
    
    conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile2);
    assert.equal(conflicts.length, 2);
    assert.equal(conflicts[0], 'facebook.com');    
    assert.equal(conflicts[1], '~Conflict_User_Two1');
    
    conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile2, 'NeurIPS', 5);
    assert.equal(conflicts.length, 2);
    assert.equal(conflicts[0], 'facebook.com');    
    assert.equal(conflicts[1], '~Conflict_User_Two1');
    
    profile1.content.relations = [
      {
        "name": "Conflict User Two",
        "relation": "Coauthor",
        "start": 1978,
        "end": 1980,
        "username": profileId2
      }
    ]    
    
    conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile2, 'NeurIPS', 5);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0], 'facebook.com');
    
    profile1.content.relations = [
      {
        "name": "Melisa Author",
        "relation": "Coauthor",
        "start": 1978,
        "end": null,
        "email": "melisa@mail.com"
      }
    ]

    const profile3 = {
      id: 'melisa@mail.com',
      content: {
        emails: ['melisa@mail.com'],
        preferredEmail: 'melisa@mail.com',
        emailsConfirmed: ['melisa@mail.com'],
        names: [],
      }
    }

    conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile3, 'default', 5);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0], 'melisa@mail.com');

    // Test comprehensive conflict policy

    // Test relations
    profile3.content.history = [
      {
        position: 'Intern',
        start: 2020,
        end: 2022,
        institution: {
          domain: 'facebook.com',
          name: 'Facebook'
        }
      }
    ]

    // Intern ignored
    conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile3, 'NeurIPS', 5);
    assert.equal(conflicts.length, 1);
    assert.equal(conflicts[0], 'melisa@mail.com');

    // Intern caught
    conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile3, 'Comprehensive', 5);
    assert.equal(conflicts.length, 2);
    assert.equal(conflicts[0], 'facebook.com');
    assert.equal(conflicts[1], 'melisa@mail.com');

    // Test publications
    const now = new Date();
    const lastYear = new Date(now);
    lastYear.setFullYear(now.getFullYear() - 1);
    const timestampLastYear = lastYear.getTime();

    // Detect conflict due to pdate
    let expectedNote = {
      id: 'noteId1',
      pdate: timestampLastYear,
      content: {
        title: { value: "Title" },
        authors: {
          value: [ "Conflict User One", "Conflict User Two" ]
        },
        authorids: {
          value: [ '~Conflict_User_One', '~Conflict_User_Two' ]
        },
        abstract: { value: "Abstract" },
        year: { "value": 2000 }
      }
    }

    profile1.content.publications = [ expectedNote ]
    profile2.content.publications = [ expectedNote ]

    conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile2, 'Comprehensive', 5);

    assert.equal(conflicts.length, 2);
    assert(conflicts.includes('facebook.com'));
    assert(conflicts.includes('noteId1'));

    // Remove pdate, check content.year in API 2 note, detect no conflict
    expectedNote = {
      id: 'noteId1',
      content: {
        title: { value: "Title" },
        authors: {
          value: [ "Conflict User One", "Conflict User Two" ]
        },
        authorids: {
          value: [ '~Conflict_User_One', '~Conflict_User_Two' ]
        },
        abstract: { value: "Abstract" },
        year: { "value": 2000 }
      }
    }

    profile1.content.publications = [ expectedNote ]
    profile2.content.publications = [ expectedNote ]

    conflicts = await this.superClient.tools.getConflicts([ profile1 ], profile2, 'Comprehensive', 5);

    assert.equal(conflicts.length, 1);
    assert(conflicts.includes('facebook.com'));
  });

  it('should convert DBLP xml to Note Edit', async function () {
    const dblpXmls = [
      '<inproceedings key="conf/acl/KimBL16" mdate="2018-09-12">\n<author>Seokhwan Kim</author>\n<author>Rafael E. Banchs</author>\n<author>Haizhou Li 0001</author>\n<title>Exploring Convolutional and Recurrent Neural Networks in Sequential Labelling for Dialogue Topic Tracking.</title>\n<year>2016</year>\n<booktitle>ACL (1)</booktitle>\n<ee>http://aclweb.org/anthology/P/P16/P16-1091.pdf</ee>\n<crossref>conf/acl/2016-1</crossref>\n<url>db/conf/acl/acl2016-1.html#KimBL16</url>\n</inproceedings>',
      '<proceedings key="conf/acl/1987" mdate="2017-05-10">\n<editor>Candy L. Sidner</editor>\n<title>25th Annual Meeting of the Association for Computational Linguistics, Stanford University, Stanford, California, USA, July 6-9, 1987.</title>\n<booktitle>ACL</booktitle>\n<publisher>ACL</publisher>\n<year>1987</year>\n<ee>http://aclweb.org/anthology/P/P87/</ee>\n<url>db/conf/acl/acl1987.html</url>\n</proceedings>\n\n',
      '<inproceedings key="conf/acl/Rajasekaran95" mdate="2016-12-19">\n<author>Sanguthevar Rajasekaran</author>\n<title>TAL Recognition in O(M(n<sup>2</sup>)) Time.</title>\n<pages>166-173</pages>\n<year>1995</year>\n<crossref>conf/acl/1995</crossref>\n<booktitle>ACL</booktitle>\n<url>db/conf/acl/acl95.html#Rajasekaran95</url>\n<ee>http://aclweb.org/anthology/P/P95/P95-1023.pdf</ee>\n</inproceedings>',
      '<inproceedings key="conf/aaai/TanYWHTS16" mdate="2018-11-20">\n<author>Mingkui Tan</author>\n<author>Yan Yan 0006</author>\n<author>Li Wang 0033</author>\n<author>Anton van den Hengel</author>\n<author>Ivor W. Tsang</author>\n<author>Qinfeng (Javen) Shi</author>\n<title>Learning Sparse Confidence-Weighted Classifier on Very High Dimensional Data.</title>\n<pages>2080-2086</pages>\n<year>2016</year>\n<booktitle>AAAI</booktitle>\n<ee>http://www.aaai.org/ocs/index.php/AAAI/AAAI16/paper/view/12329</ee>\n<crossref>conf/aaai/2016</crossref>\n<url>db/conf/aaai/aaai2016.html#TanYWHTS16</url>\n</inproceedings>',
      '<inproceedings key="conf/bic-ta/Liu22" mdate="2023-07-21"><author orcid="0000-0002-4608-9448" pid="228/3773">Xukun Liu</author><title>The Utilities of Evolutionary Multiobjective Optimization for Neural Architecture Search - An Empirical Perspective.</title><pages>179-195</pages><year>2022</year><booktitle>BIC-TA</booktitle><ee>https://doi.org/10.1007/978-981-99-1549-1_15</ee><crossref>conf/bic-ta/2022</crossref><url>db/conf/bic-ta/bic-ta2022.html#Liu22</url></inproceedings>'
    ];

    const resolved = [
      {
        externalId: 'dblp:conf/acl/KimBL16',
        cdate: 1451606400000,
        pdate: Date.UTC(2016, 11, 31),
        content: {
          venue: { value: 'ACL (1) 2016' },
          venueid: { value: 'dblp.org/conf/ACL/2016' },
          _bibtex: { value: '@inproceedings{DBLP:conf/acl/KimBL16,\n  author={Seokhwan Kim and Rafael E. Banchs and Haizhou Li},\n  title={Exploring Convolutional and Recurrent Neural Networks in Sequential Labelling for Dialogue Topic Tracking},\n  year={2016},\n  cdate={1451606400000},\n  url={http://aclweb.org/anthology/P/P16/P16-1091.pdf},\n  booktitle={ACL (1)},\n  crossref={conf/acl/2016-1}\n}\n' },
          authors: { value: [ 'Seokhwan Kim', 'Rafael E. Banchs', 'Haizhou Li' ] },
          authorids: { value: [
            '',
            '',
            ''
          ] },
          'pdf': { value: 'http://aclweb.org/anthology/P/P16/P16-1091.pdf' },
          'title': { value: 'Exploring Convolutional and Recurrent Neural Networks in Sequential Labelling for Dialogue Topic Tracking' }
        }
      },
      {
        externalId: 'dblp:conf/acl/1987',
        cdate: 536457600000,
        pdate: Date.UTC(1987, 11, 31),
        content: {
          venue: { value: 'ACL 1987' },
          venueid: { value: 'dblp.org/conf/ACL/1987' },
          _bibtex: { value: '@proceedings{DBLP:conf/acl/1987,\n  author={},\n  title={25th Annual Meeting of the Association for Computational Linguistics, Stanford University, Stanford, California, USA, July 6-9, 1987},\n  year={1987},\n  cdate={536457600000},\n  url={http://aclweb.org/anthology/P/P87/},\n  booktitle={ACL},\n  publisher={ACL}\n}\n' },
          authors: { value: [] },
          authorids: { value: [] },
          html: { value: 'http://aclweb.org/anthology/P/P87/' },
          title: { value: '25th Annual Meeting of the Association for Computational Linguistics, Stanford University, Stanford, California, USA, July 6-9, 1987' }
        }
      },
      {
        externalId: 'dblp:conf/acl/Rajasekaran95',
        cdate: 788918400000,
        pdate: Date.UTC(1995, 11, 31),
        content: {
          venue: { value: 'ACL 1995' },
          venueid: { value: 'dblp.org/conf/ACL/1995' },
          _bibtex: { value: '@inproceedings{DBLP:conf/acl/Rajasekaran95,\n  author={Sanguthevar Rajasekaran},\n  title={TAL Recognition in O(M(n2)) Time},\n  year={1995},\n  cdate={788918400000},\n  pages={166-173},\n  url={http://aclweb.org/anthology/P/P95/P95-1023.pdf},\n  booktitle={ACL},\n  crossref={conf/acl/1995}\n}\n' },
          authors: { value: [ 'Sanguthevar Rajasekaran' ] },
          authorids: { value: [ '' ] },
          pdf: { value: 'http://aclweb.org/anthology/P/P95/P95-1023.pdf' },
          title: { value: 'TAL Recognition in O(M(n2)) Time' }
        }
      },
      {
        externalId: 'dblp:conf/aaai/TanYWHTS16',
        cdate: 1451606400000,
        pdate: Date.UTC(2016, 11, 31),
        content: {
          venue: { value: 'AAAI 2016' },
          venueid: { value: 'dblp.org/conf/AAAI/2016' },
          _bibtex: { value: '@inproceedings{DBLP:conf/aaai/TanYWHTS16,\n  author={Mingkui Tan and Yan Yan and Li Wang and Anton van den Hengel and Ivor W. Tsang and Qinfeng Javen Shi},\n  title={Learning Sparse Confidence-Weighted Classifier on Very High Dimensional Data},\n  year={2016},\n  cdate={1451606400000},\n  pages={2080-2086},\n  url={http://www.aaai.org/ocs/index.php/AAAI/AAAI16/paper/view/12329},\n  booktitle={AAAI},\n  crossref={conf/aaai/2016}\n}\n' },
          authors: { value: [ 'Mingkui Tan', 'Yan Yan', 'Li Wang', 'Anton van den Hengel', 'Ivor W. Tsang', 'Qinfeng Javen Shi' ] },
          authorids: { value: [
            '',
            '',
            '',
            '',
            '',
            ''
          ]},
          html: { value: 'http://www.aaai.org/ocs/index.php/AAAI/AAAI16/paper/view/12329' },
          title: { value: 'Learning Sparse Confidence-Weighted Classifier on Very High Dimensional Data' }
        }
      },
      {
        externalId: 'dblp:conf/bic-ta/Liu22',
        cdate: 1640995200000,
        pdate: Date.UTC(2022, 11, 31),
        content: {
          title: {value: 'The Utilities of Evolutionary Multiobjective Optimization for Neural Architecture Search - An Empirical Perspective'},
          _bibtex: {value: '@inproceedings{DBLP:conf/bic-ta/Liu22,\n  author={Xukun Liu},\n  title={The Utilities of Evolutionary Multiobjective Optimization for Neural Architecture Search - An Empirical Perspective},\n  year={2022},\n  cdate={1640995200000},\n  pages={179-195},\n  url={https://doi.org/10.1007/978-981-99-1549-1_15},\n  booktitle={BIC-TA},\n  crossref={conf/bic-ta/2022}\n}\n'},
          authors: { value: ['Xukun Liu'] },
          authorids: { value: [''] },
          venue: { value: 'BIC-TA 2022' },
          venueid: { value: 'dblp.org/conf/BIC-TA/2022' },
          html: { value: 'https://doi.org/10.1007/978-981-99-1549-1_15' }
        }
      }
    ];

    for (let i = 0; i < dblpXmls.length; i++) {
      const note = Tools.convertDblpXmlToNote(dblpXmls[i]);
      const resolvedNote = resolved[i];
      assert.strictEqual(note.externalId, resolvedNote.externalId);
      assert.equal(note.pdate, resolvedNote.pdate);
      assert.equal(note.cdate, resolvedNote.cdate);
      for (const [ key, { value } ] of Object.entries(resolvedNote.content)) {
        if (Array.isArray(value)) {
          assert.equal(note.content[key].value.length, value.length);
          for (let i = 0; i < value.length; i++) {
            assert.equal(note.content[key].value[i], value[i]);
          }
        } else {
          assert.equal(note.content[key].value, value);
        }
      }
    }
  });

  it('should convert raw ORCID Json object to note edit', function () {
    // no pdf no abstact no contributer with orcid publication date with only year
    let rawOrcidJson = {
      "created-date": {
        "value": 1592855844182
      },
      "last-modified-date": {
        "value": 1663265211991
      },
      "source": {
        "source-orcid": null,
        "source-client-id": {
          "uri": "https://orcid.org/client/0000-0001-9884-1913",
          "path": "0000-0001-9884-1913",
          "host": "orcid.org"
        },
        "source-name": {
          "value": "Crossref"
        },
        "assertion-origin-orcid": null,
        "assertion-origin-client-id": null,
        "assertion-origin-name": null
      },
      "put-code": 76065020,
      "path": "/0000-0002-0613-2229/work/76065020",
      "title": {
        "title": {
          "value": "Cascade optical coherence tomography (C-OCT)"
        },
        "subtitle": null,
        "translated-title": null
      },
      "journal-title": {
        "value": "Optics Express"
      },
      "short-description": null,
      "citation": {
        "citation-type": "bibtex",
        "citation-value": "<head>\n<META HTTP-EQUIV=\"Refresh\" CONTENT=\"0;URL=/servlet/useragent\">\n</head>\n"
      },
      "type": "journal-article",
      "publication-date": {
        "year": {
          "value": "2020"
        },
        "month": null,
        "day": null
      },
      "external-ids": {
        "external-id": [
          {
            "external-id-type": "doi",
            "external-id-value": "10.1364/OE.394638",
            "external-id-normalized": {
              "value": "10.1364/oe.394638",
              "transient": true
            },
            "external-id-normalized-error": null,
            "external-id-url": {
              "value": "https://doi.org/10.1364/OE.394638"
            },
            "external-id-relationship": "self"
          }
        ]
      },
      "url": {
        "value": "https://doi.org/10.1364/OE.394638"
      },
      "contributors": {
        "contributor": [
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Andres Garcia Coleto"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Benjamin Moon"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Jonathan C. Papa"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Michael Pomerantz"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Jannick P. Rolland"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          }
        ]
      },
      "language-code": null,
      "country": null,
      "visibility": "public"
    }
    let expectedNote = {
      externalId: "doi:10.1364/oe.394638",
      cdate: 1592855844182,
      pdate: new Date(2020, 0, 1).getTime(),
      content: {
        title: { value: "Cascade optical coherence tomography (C-OCT)" },
        authors: {
          value: [
            "Andres Garcia Coleto",
            "Benjamin Moon",
            "Jonathan C. Papa",
            "Michael Pomerantz",
            "Jannick P. Rolland"
          ]
        },
        authorids: {
          value: [
            "https://orcid.org/orcid-search/search?searchQuery=Andres Garcia Coleto",
            "https://orcid.org/orcid-search/search?searchQuery=Benjamin Moon",
            "https://orcid.org/orcid-search/search?searchQuery=Jonathan C. Papa",
            "https://orcid.org/orcid-search/search?searchQuery=Michael Pomerantz",
            "https://orcid.org/orcid-search/search?searchQuery=Jannick P. Rolland"
          ]
        },
        // abstract: { value: null }, empty abstract should not be included
        _bibtex: { value: "<head>\n<META HTTP-EQUIV=\"Refresh\" CONTENT=\"0;URL=/servlet/useragent\">\n</head>\n" },
        venue: { value: "Optics Express" },
        html: { value: "https://doi.org/10.1364/OE.394638" },

      }
    }
    assert.deepStrictEqual(Tools.convertORCIDJsonToNote(rawOrcidJson), expectedNote);

    // publication date with year month day no bibtex
    rawOrcidJson = {
      "created-date": {
        "value": 1742577867171
      },
      "last-modified-date": {
        "value": 1742577867171
      },
      "source": {
        "source-orcid": null,
        "source-client-id": {
          "uri": "https://orcid.org/client/0000-0001-9884-1913",
          "path": "0000-0001-9884-1913",
          "host": "orcid.org"
        },
        "source-name": {
          "value": "Crossref"
        },
        "assertion-origin-orcid": null,
        "assertion-origin-client-id": null,
        "assertion-origin-name": null
      },
      "put-code": 180585244,
      "path": "/0000-0002-3491-5968/work/180585244",
      "title": {
        "title": {
          "value": "Introduction to the Special Issue on Knowledge Transferring for Recommender Systems"
        },
        "subtitle": null,
        "translated-title": null
      },
      "journal-title": {
        "value": "ACM Transactions on Recommender Systems"
      },
      "short-description": "test short description",
      "citation": null,
      "type": "journal-article",
      "publication-date": {
        "year": {
          "value": "2025"
        },
        "month": {
          "value": "09"
        },
        "day": {
          "value": "30"
        }
      },
      "external-ids": {
        "external-id": [
          {
            "external-id-type": "doi",
            "external-id-value": "10.1145/3715601",
            "external-id-normalized": {
              "value": "10.1145/3715601",
              "transient": true
            },
            "external-id-normalized-error": null,
            "external-id-url": {
              "value": "https://doi.org/10.1145/3715601"
            },
            "external-id-relationship": "self"
          }
        ]
      },
      "url": {
        "value": "https://doi.org/10.1145/3715601"
      },
      "contributors": {
        "contributor": [
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Zhiwei Liu"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Hao Peng"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Caiming Xiong"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Julian McAuley"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Philip Yu"
            },
            "contributor-email": null,
            "contributor-attributes": {
              "contributor-sequence": null,
              "contributor-role": "author"
            }
          }
        ]
      },
      "language-code": null,
      "country": null,
      "visibility": "public"
    }
    expectedNote = {
      externalId: "doi:10.1145/3715601",
      cdate: 1742577867171,
      pdate: new Date(2025, 8, 30).getTime(),
      content: {
        title: { value: "Introduction to the Special Issue on Knowledge Transferring for Recommender Systems" },
        authors: {
          value: [
            "Zhiwei Liu",
            "Hao Peng",
            "Caiming Xiong",
            "Julian McAuley",
            "Philip Yu"
          ]
        },
        authorids: {
          value: [
            "https://orcid.org/orcid-search/search?searchQuery=Zhiwei Liu",
            "https://orcid.org/orcid-search/search?searchQuery=Hao Peng",
            "https://orcid.org/orcid-search/search?searchQuery=Caiming Xiong",
            "https://orcid.org/orcid-search/search?searchQuery=Julian McAuley",
            "https://orcid.org/orcid-search/search?searchQuery=Philip Yu"
          ]
        },
        abstract: { value: "test short description" },
        venue: { value: "ACM Transactions on Recommender Systems" },
        html: { value: "https://doi.org/10.1145/3715601" },

      }
    }
    assert.deepStrictEqual(Tools.convertORCIDJsonToNote(rawOrcidJson), expectedNote);

    // no journal titile, use source as venue
    rawOrcidJson = {
      "created-date": {
        "value": 1747143994104
      },
      "last-modified-date": {
        "value": 1747143994104
      },
      "source": {
        "source-orcid": null,
        "source-client-id": {
          "uri": "https://orcid.org/client/APP-GMH5NW3CFA3HLFZ9",
          "path": "APP-GMH5NW3CFA3HLFZ9",
          "host": "orcid.org"
        },
        "source-name": {
          "value": "University of Oxford - Symplectic Elements"
        },
        "assertion-origin-orcid": null,
        "assertion-origin-client-id": null,
        "assertion-origin-name": null
      },
      "put-code": 183966518,
      "path": "/0000-0003-2391-5361/work/183966518",
      "title": {
        "title": {
          "value": "High-performance automated abstract screening with large language model ensembles"
        },
        "subtitle": null,
        "translated-title": null
      },
      "journal-title": null,
      "short-description": null,
      "citation": {
        "citation-type": "bibtex",
        "citation-value": "@misc{sanghera2024highperformanceensembles,\nauthor = {Sanghera, R and Thirunavukarasu, AJ and Khoury, ME and O'Logbon, J and Chen, Y and Watt, A and Mahmood, M and Butt, H and Nishimura, G and Soltan, A},\nmonth = {Nov},\ntitle = {High-performance automated abstract screening with large language model ensembles},\nyear = {2024},\ndoi = {10.48550/arxiv.2411.02451},\nkeyword = {46 Information and Computing Sciences},\nkeyword = {5204 Cognitive and Computational Psychology},\nkeyword = {52 Psychology},\nday = {3},\n}\n"
      },
      "type": "other",
      "publication-date": {
        "year": {
          "value": "2024"
        },
        "month": {
          "value": "11"
        },
        "day": {
          "value": "03"
        }
      },
      "external-ids": {
        "external-id": [
          {
            "external-id-type": "arxiv",
            "external-id-value": "arXiv:2411.02451",
            "external-id-normalized": {
              "value": "arXiv:2411.02451",
              "transient": true
            },
            "external-id-normalized-error": null,
            "external-id-url": null,
            "external-id-relationship": "self"
          },
          {
            "external-id-type": "doi",
            "external-id-value": "10.48550/arxiv.2411.02451",
            "external-id-normalized": {
              "value": "10.48550/arxiv.2411.02451",
              "transient": true
            },
            "external-id-normalized-error": null,
            "external-id-url": null,
            "external-id-relationship": "self"
          },
          {
            "external-id-type": "source-work-id",
            "external-id-value": "2123560",
            "external-id-normalized": {
              "value": "2123560",
              "transient": true
            },
            "external-id-normalized-error": null,
            "external-id-url": null,
            "external-id-relationship": "self"
          }
        ]
      },
      "url": {
        "value": "https://app.dimensions.ai/details/publication/pub.1182049962"
      },
      "contributors": {
        "contributor": [
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Rohan Sanghera"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Arun James Thirunavukarasu"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Marc El Khoury"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Jessica O'Logbon"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Yuqing Chen"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Archie Watt"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Mustafa Mahmood"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "Hamid Butt"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": null,
            "credit-name": {
              "value": "George Nishimura"
            },
            "contributor-email": null,
            "contributor-attributes": null
          },
          {
            "contributor-orcid": {
              "uri": null,
              "path": "0000-0003-2391-5361",
              "host": "https://orcid.org/"
            },
            "credit-name": {
              "value": "Andrew Soltan"
            },
            "contributor-email": null,
            "contributor-attributes": null
          }
        ]
      },
      "language-code": null,
      "country": null,
      "visibility": "public"
    }
    expectedNote = {
      externalId: "doi:10.48550/arxiv.2411.02451",
      cdate: 1747143994104,
      pdate: new Date(2024, 10, 3).getTime(),
      content: {
        title: {
          value:
            "High-performance automated abstract screening with large language model ensembles",
        },
        authors: {
          value: [
            "Rohan Sanghera",
            "Arun James Thirunavukarasu",
            "Marc El Khoury",
            "Jessica O'Logbon",
            "Yuqing Chen",
            "Archie Watt",
            "Mustafa Mahmood",
            "Hamid Butt",
            "George Nishimura",
            "Andrew Soltan",
          ],
        },
        authorids: {
          value: [
            "https://orcid.org/orcid-search/search?searchQuery=Rohan Sanghera",
            "https://orcid.org/orcid-search/search?searchQuery=Arun James Thirunavukarasu",
            "https://orcid.org/orcid-search/search?searchQuery=Marc El Khoury",
            "https://orcid.org/orcid-search/search?searchQuery=Jessica O'Logbon",
            "https://orcid.org/orcid-search/search?searchQuery=Yuqing Chen",
            "https://orcid.org/orcid-search/search?searchQuery=Archie Watt",
            "https://orcid.org/orcid-search/search?searchQuery=Mustafa Mahmood",
            "https://orcid.org/orcid-search/search?searchQuery=Hamid Butt",
            "https://orcid.org/orcid-search/search?searchQuery=George Nishimura",
            "https://orcid.org/orcid-search/search?searchQuery=Andrew Soltan",
          ],
        },
        _bibtex: {
          value:
            "@misc{sanghera2024highperformanceensembles,\nauthor = {Sanghera, R and Thirunavukarasu, AJ and Khoury, ME and O'Logbon, J and Chen, Y and Watt, A and Mahmood, M and Butt, H and Nishimura, G and Soltan, A},\nmonth = {Nov},\ntitle = {High-performance automated abstract screening with large language model ensembles},\nyear = {2024},\ndoi = {10.48550/arxiv.2411.02451},\nkeyword = {46 Information and Computing Sciences},\nkeyword = {5204 Cognitive and Computational Psychology},\nkeyword = {52 Psychology},\nday = {3},\n}\n",
        },
        venue: { value: "University of Oxford - Symplectic Elements" }, // no journal title so fall back to source
        html: {
          value: "https://app.dimensions.ai/details/publication/pub.1182049962",
        },
      },
    };

    assert.deepStrictEqual(Tools.convertORCIDJsonToNote(rawOrcidJson), expectedNote);

    // author name has space
    rawOrcidJson = {
      "created-date": {
          "value": 1714030886118
      },
      "last-modified-date": {
          "value": 1714030886118
      },
      "source": {
          "source-orcid": null,
          "source-client-id": {
              "uri": "https://orcid.org/client/0000-0001-9884-1913",
              "path": "0000-0001-9884-1913",
              "host": "orcid.org"
          },
          "source-name": {
              "value": "Crossref"
          },
          "assertion-origin-orcid": null,
          "assertion-origin-client-id": null,
          "assertion-origin-name": null
      },
      "put-code": 158406720,
      "path": "/0009-0005-1338-3228/work/158406720",
      "title": {
          "title": {
              "value": "High-Precision Visual Servoing for the Neutron Diffractometer STRESS-SPEC at MLZ"
          },
          "subtitle": null,
          "translated-title": null
      },
      "journal-title": {
          "value": "Sensors"
      },
      "short-description": null,
      "citation": null,
      "type": "journal-article",
      "publication-date": {
          "year": {
              "value": "2024"
          },
          "month": {
              "value": "04"
          },
          "day": {
              "value": "24"
          }
      },
      "external-ids": {
          "external-id": [
              {
                  "external-id-type": "doi",
                  "external-id-value": "10.3390/s24092703",
                  "external-id-normalized": {
                      "value": "10.3390/s24092703",
                      "transient": true
                  },
                  "external-id-normalized-error": null,
                  "external-id-url": {
                      "value": "https://doi.org/10.3390/s24092703"
                  },
                  "external-id-relationship": "self"
              }
          ]
      },
      "url": {
          "value": "https://doi.org/10.3390/s24092703"
      },
      "contributors": {
          "contributor": [
              {
                  "contributor-orcid": null,
                  "credit-name": {
                      "value": "Martin Landesberger "
                  },
                  "contributor-email": null,
                  "contributor-attributes": {
                      "contributor-sequence": null,
                      "contributor-role": "author"
                  }
              },
              {
                  "contributor-orcid": null,
                  "credit-name": {
                      "value": "Oguz Kedilioglu "
                  },
                  "contributor-email": null,
                  "contributor-attributes": {
                      "contributor-sequence": null,
                      "contributor-role": "author"
                  }
              },
              {
                  "contributor-orcid": null,
                  "credit-name": {
                      "value": "Lijiu Wang "
                  },
                  "contributor-email": null,
                  "contributor-attributes": {
                      "contributor-sequence": null,
                      "contributor-role": "author"
                  }
              },
              {
                  "contributor-orcid": null,
                  "credit-name": {
                      "value": "Weimin Gan "
                  },
                  "contributor-email": null,
                  "contributor-attributes": {
                      "contributor-sequence": null,
                      "contributor-role": "author"
                  }
              },
              {
                  "contributor-orcid": null,
                  "credit-name": {
                      "value": "Joana Rebelo Kornmeier "
                  },
                  "contributor-email": null,
                  "contributor-attributes": {
                      "contributor-sequence": null,
                      "contributor-role": "author"
                  }
              },
              {
                  "contributor-orcid": null,
                  "credit-name": {
                      "value": "Sebastian Reitelshöfer "
                  },
                  "contributor-email": null,
                  "contributor-attributes": {
                      "contributor-sequence": null,
                      "contributor-role": "author"
                  }
              },
              {
                  "contributor-orcid": null,
                  "credit-name": {
                      "value": "Jörg Franke "
                  },
                  "contributor-email": null,
                  "contributor-attributes": {
                      "contributor-sequence": null,
                      "contributor-role": "author"
                  }
              },
              {
                  "contributor-orcid": null,
                  "credit-name": {
                      "value": "Michael Hofmann "
                  },
                  "contributor-email": null,
                  "contributor-attributes": {
                      "contributor-sequence": null,
                      "contributor-role": "author"
                  }
              }
          ]
      },
      "language-code": null,
      "country": null,
      "visibility": "public"
    } 

    expectedNote = {
      externalId: "doi:10.3390/s24092703",
      cdate: 1714030886118,
      pdate: new Date(2024, 3, 24).getTime(),
      content: {
        title: {
          value:
            "High-Precision Visual Servoing for the Neutron Diffractometer STRESS-SPEC at MLZ",
        },
        authors: {
          value: [
            "Martin Landesberger",
            "Oguz Kedilioglu",
            "Lijiu Wang",
            "Weimin Gan",
            "Joana Rebelo Kornmeier",
            "Sebastian Reitelshöfer",
            "Jörg Franke",
            "Michael Hofmann"
          ],
        },
        authorids: {
          value: [
            "https://orcid.org/orcid-search/search?searchQuery=Martin Landesberger",
            "https://orcid.org/orcid-search/search?searchQuery=Oguz Kedilioglu",
            "https://orcid.org/orcid-search/search?searchQuery=Lijiu Wang",
            "https://orcid.org/orcid-search/search?searchQuery=Weimin Gan",
            "https://orcid.org/orcid-search/search?searchQuery=Joana Rebelo Kornmeier",
            "https://orcid.org/orcid-search/search?searchQuery=Sebastian Reitelshöfer",
            "https://orcid.org/orcid-search/search?searchQuery=Jörg Franke",
            "https://orcid.org/orcid-search/search?searchQuery=Michael Hofmann",  
          ],
        },
  
        venue: { value: "Sensors" },
        html: {
          value: "https://doi.org/10.3390/s24092703",
        },
      },
    };

    assert.deepStrictEqual(Tools.convertORCIDJsonToNote(rawOrcidJson), expectedNote);

  });

  it('should convert arxiv xml to note edit', function () {
    let rawiarxivxml = `<entry>
            <id>http://arxiv.org/abs/2509.14206v1</id>
            <updated>2025-09-17T17:37:25Z</updated>
            <published>2025-09-17T17:37:25Z</published>
            <title>Looking into the faintEst WIth MUSE (LEWIS): Exploring the nature of
      ultra-diffuse galaxies in the Hydra-I cluster IV. A study of the Globular
      Cluster population in four UDGs</title>
            <summary>  As old stellar systems, globular clusters (GCs) are key fossil tracers of
    galaxy formation and interaction histories. This paper is part of the LEWIS
    project, an integral-field spectroscopic survey of ultra-diffuse galaxies
    (UDGs) in the Hydra I cluster. We use MUSE spectroscopy and new VIRCAM $H$-band
    imaging data to study the GC populations and dark matter content in four dwarf
    galaxies. We retrieved line-of-sight velocities for all sources in the observed
    MUSE fields. Since the spectroscopic measurements are limited to relatively
    bright sources, we developed a multi-band photometric procedure to identify
    additional GC candidates too faint for spectroscopic confirmation. GC
    candidates were selected using a combination of photometric properties and
    morphometric criteria. Additionally, the $H$-band observations were used to
    constrain the stellar masses of the studied galaxies. Based on the
    spectroscopic classification, we confirm one GC in UDG3, two in UDG7, and four
    in UDG11, while UDG9 has no spectroscopically confirmed bright GCs. We identify
    four intra-cluster GCs in the vicinity of UDG3 and UDG11, and one ultra-compact
    dwarf with a radial velocity only $\Delta v = -85 \pm 10\mathrm{km\ s^{-1}}$
    relative to UDG7, suggesting it may be bound to it. Considering completeness
    corrections and accounting for possible contamination, from photometry we
    estimate that the number of GCs ranges between 0 and $\sim40$ for the
    investigated UDGs. Their specific frequencies suggest that three out of four
    UDGs are either GC-rich, similar to those in the Coma cluster, or belong to an
    intermediate population as seen in the Perseus cluster. Dark matter content
    estimates, inferred from GC counts and stellar mass, indicate that these
    galaxies are dark-matter dominated, with dynamical-to-stellar mass ratios of
    $M_{\mathrm{dyn}} / M_\star \sim 10-1000$.
    </summary>
            <author>
                <name>Marco Mirabile</name>
            </author>
            <author>
                <name>Michele Cantiello</name>
            </author>
            <author>
                <name>Marina Rejkuba</name>
            </author>
            <author>
                <name>Steffen Mieske</name>
            </author>
            <author>
                <name>Enrichetta Iodice</name>
            </author>
            <author>
                <name>Chiara Buttitta</name>
            </author>
            <author>
                <name>Maria Luisa Buzzo</name>
            </author>
            <author>
                <name>Johanna Hartke</name>
            </author>
            <author>
                <name>Goran Doll</name>
            </author>
            <author>
                <name>Luca Rossi</name>
            </author>
            <author>
                <name>Magda Arnaboldi</name>
            </author>
            <author>
                <name>Marica Branchesi</name>
            </author>
            <author>
                <name>Giuseppe D'Ago</name>
            </author>
            <author>
                <name>Jesus Falcon-Barroso</name>
            </author>
            <author>
                <name>Katja Fahrion</name>
            </author>
            <author>
                <name>Duncan A. Forbes</name>
            </author>
            <author>
                <name>Marco Gullieuszik</name>
            </author>
            <author>
                <name>Michael Hilker</name>
            </author>
            <author>
                <name>Felipe S. Lohmann</name>
            </author>
            <author>
                <name>Maurizio Paolillo</name>
            </author>
            <author>
                <name>Gabriele Riccio</name>
            </author>
            <author>
                <name>Tom Richtler</name>
            </author>
            <author>
                <name>Marilena Spavone</name>
            </author>
            <arxiv:comment xmlns:arxiv="http://arxiv.org/schemas/atom">25 pages, 24 figures, 7 tables. Accepted for publication in A&amp;A</arxiv:comment>
            <link href="http://arxiv.org/abs/2509.14206v1" rel="alternate" type="text/html"/>
            <link title="pdf" href="http://arxiv.org/pdf/2509.14206v1" rel="related" type="application/pdf"/>
            <arxiv:primary_category xmlns:arxiv="http://arxiv.org/schemas/atom" term="astro-ph.GA" scheme="http://arxiv.org/schemas/atom"/>
            <category term="astro-ph.GA" scheme="http://arxiv.org/schemas/atom"/>
        </entry>`
    let expectedNote={
      content: {
        title: {
          value: 'Looking into the faintEst WIth MUSE (LEWIS): Exploring the nature of ultra-diffuse galaxies in the Hydra-I cluster IV. A study of the Globular Cluster population in four UDGs'
        },
        abstract: {
          value: 'As old stellar systems, globular clusters (GCs) are key fossil tracers of galaxy formation and interaction histories. This paper is part of the LEWIS project, an integral-field spectroscopic survey of ultra-diffuse galaxies (UDGs) in the Hydra I cluster. We use MUSE spectroscopy and new VIRCAM $H$-band imaging data to study the GC populations and dark matter content in four dwarf galaxies. We retrieved line-of-sight velocities for all sources in the observed MUSE fields. Since the spectroscopic measurements are limited to relatively bright sources, we developed a multi-band photometric procedure to identify additional GC candidates too faint for spectroscopic confirmation. GC candidates were selected using a combination of photometric properties and morphometric criteria. Additionally, the $H$-band observations were used to constrain the stellar masses of the studied galaxies. Based on the spectroscopic classification, we confirm one GC in UDG3, two in UDG7, and four in UDG11, while UDG9 has no spectroscopically confirmed bright GCs. We identify four intra-cluster GCs in the vicinity of UDG3 and UDG11, and one ultra-compact dwarf with a radial velocity only $Delta v = -85 pm 10mathrm{km s^{-1}}$ relative to UDG7, suggesting it may be bound to it. Considering completeness corrections and accounting for possible contamination, from photometry we estimate that the number of GCs ranges between 0 and $sim40$ for the investigated UDGs. Their specific frequencies suggest that three out of four UDGs are either GC-rich, similar to those in the Coma cluster, or belong to an intermediate population as seen in the Perseus cluster. Dark matter content estimates, inferred from GC counts and stellar mass, indicate that these galaxies are dark-matter dominated, with dynamical-to-stellar mass ratios of $M_{mathrm{dyn}} / M_star sim 10-1000$.'
        },
        authors: {
          value: [
            { fullname: 'Marco Mirabile', username: '' },
            { fullname: 'Michele Cantiello', username: '' },
            { fullname: 'Marina Rejkuba', username: '' },
            { fullname: 'Steffen Mieske', username: '' },
            { fullname: 'Enrichetta Iodice', username: '' },
            { fullname: 'Chiara Buttitta', username: '' },
            { fullname: 'Maria Luisa Buzzo', username: '' },
            { fullname: 'Johanna Hartke', username: '' },
            { fullname: 'Goran Doll', username: '' },
            { fullname: 'Luca Rossi', username: '' },
            { fullname: 'Magda Arnaboldi', username: '' },
            { fullname: 'Marica Branchesi', username: '' },
            { fullname: "Giuseppe D'Ago", username: '' },
            { fullname: 'Jesus Falcon-Barroso', username: '' },
            { fullname: 'Katja Fahrion', username: '' },
            { fullname: 'Duncan A. Forbes', username: '' },
            { fullname: 'Marco Gullieuszik', username: '' },
            { fullname: 'Michael Hilker', username: '' },
            { fullname: 'Felipe S. Lohmann', username: '' },
            { fullname: 'Maurizio Paolillo', username: '' },
            { fullname: 'Gabriele Riccio', username: '' },
            { fullname: 'Tom Richtler', username: '' },
            { fullname: 'Marilena Spavone', username: '' }
          ]
        },
        ['subject_areas']: { value: [ 'astro-ph.GA' ] },
        pdf: { value: 'http://arxiv.org/pdf/2509.14206v1' }
      },
      pdate: 1758130645000,
      mdate: 1758130645000,
      externalId: 'arxiv:2509.14206v1'
    }
    assert.deepStrictEqual(Tools.convertArxivXmlToNote(rawiarxivxml), expectedNote);
  });

  it('should removeNSPrefix when converting arxiv xml to note edit to handle xml posted by script', function () {
    let rawiarxivxml = `<ns0:entry xmlns:ns0="http://www.w3.org/2005/Atom" xmlns:ns1="http://arxiv.org/schemas/atom">
        <ns0:id>http://arxiv.org/abs/2512.20848v1</ns0:id>
        <ns0:title>Nemotron 3 Nano: Open, Efficient Mixture-of-Experts Hybrid Mamba-Transformer Model for Agentic Reasoning</ns0:title>
        <ns0:updated>2025-12-23T23:54:32Z</ns0:updated>
        <ns0:link href="https://arxiv.org/abs/2512.20848v1" rel="alternate" type="text/html" />
        <ns0:link href="https://arxiv.org/pdf/2512.20848v1" rel="related" type="application/pdf" title="pdf" />
        <ns0:summary>We present Nemotron 3 Nano 30B-A3B, a Mixture-of-Experts hybrid Mamba-Transformer language model.</ns0:summary>
        <ns0:category term="cs.CL" scheme="http://arxiv.org/schemas/atom" />
        <ns0:category term="cs.AI" scheme="http://arxiv.org/schemas/atom" />
        <ns0:category term="cs.LG" scheme="http://arxiv.org/schemas/atom" />
        <ns0:published>2025-12-23T23:54:32Z</ns0:published>
        <ns1:primary_category term="cs.CL" />
        <ns0:author>
          <ns0:name> NVIDIA</ns0:name>
        </ns0:author>
        <ns0:author>
          <ns0:name> :</ns0:name>
        </ns0:author>
        <ns0:author>
          <ns0:name>Aaron Blakeman</ns0:name>
        </ns0:author>
        <ns0:author>
          <ns0:name>Aaron Grattafiori</ns0:name>
        </ns0:author>
        <ns0:author>
          <ns0:name>Aarti Basant</ns0:name>
        </ns0:author>
        <ns0:author>
          <ns0:name>Abhibha Gupta</ns0:name>
        </ns0:author>
        <ns0:author>
          <ns0:name>Abhinav Khattar</ns0:name>
        </ns0:author>
      </ns0:entry>`
    let expectedNote = {
      content: {
        title: {
          value: 'Nemotron 3 Nano: Open, Efficient Mixture-of-Experts Hybrid Mamba-Transformer Model for Agentic Reasoning'
        },
        abstract: {
          value: 'We present Nemotron 3 Nano 30B-A3B, a Mixture-of-Experts hybrid Mamba-Transformer language model.'
        },
        authors: {
          value: [
            { fullname: 'NVIDIA', username: '' },
            { fullname: ':', username: '' },
            { fullname: 'Aaron Blakeman', username: '' },
            { fullname: 'Aaron Grattafiori', username: '' },
            { fullname: 'Aarti Basant', username: '' },
            { fullname: 'Abhibha Gupta', username: '' },
            { fullname: 'Abhinav Khattar', username: '' },
          ]
        },
        ['subject_areas']: { value: ['cs.CL', 'cs.AI', 'cs.LG'] },
        pdf: { value: 'https://arxiv.org/pdf/2512.20848v1' }
      },
      pdate: 1766534072000,
      mdate: 1766534072000,
      externalId: 'arxiv:2512.20848v1'
    }
    assert.deepStrictEqual(Tools.convertArxivXmlToNote(rawiarxivxml), expectedNote);
  });

  it('should handle single author paper when converting arxiv xml to note edit', function () {
    let rawiarxivxml = `<entry>
      <id>http://arxiv.org/abs/2610.34133v2</id>
      <title>Smart charging without rebound peaks: Wholesale price feedback limits distribution grid peaks from price-responsive electric vehicles</title>
      <updated>2026-10-30T06:44:43Z</updated>
      <link href="https://arxiv.org/abs/2610.34133v2" rel="alternate" type="text/html"/>
      <link href="https://arxiv.org/pdf/2610.34133v2" rel="related" type="application/pdf" title="pdf"/>
      <summary>Studies on price-optimized EV charging consistently find that the common price signal synchronizes charging of the entire fleet of cars in the cheapest hours and creates new "rebound" load peaks in low-voltage grids.</summary>
      <category term="econ.GN" scheme="http://arxiv.org/schemas/atom"/>
      <published>2026-10-25T08:04:55Z</published>
      <arxiv:comment>This work has been submitted to the IEEE for possible publication. Copyright may be transferred without notice, after which this version may no longer be accessible</arxiv:comment>
      <arxiv:primary_category term="econ.GN"/>
      <author>
        <name>Lion Hirth</name>
      </author>
    </entry>`
    let expectedNote = {
      content: {
        title: {
          value: 'Smart charging without rebound peaks: Wholesale price feedback limits distribution grid peaks from price-responsive electric vehicles'
        },
        abstract: {
          value: 'Studies on price-optimized EV charging consistently find that the common price signal synchronizes charging of the entire fleet of cars in the cheapest hours and creates new "rebound" load peaks in low-voltage grids.'
        },
        authors: {
          value: [
            { fullname: 'Lion Hirth', username: '' }
          ]
        },
        ['subject_areas']: { value: ['econ.GN'] },
        pdf: { value: 'https://arxiv.org/pdf/2610.34133v2' }
      },
      pdate: 1792915495000,
      mdate: 1793342683000,
      externalId: 'arxiv:2610.34133v2'
    }
    assert.deepStrictEqual(Tools.convertArxivXmlToNote(rawiarxivxml), expectedNote);
  });

  it('should try to extract the abstract but get a 404 error', async function () {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response('Error: Page not found', { status: 404 });

    try {
      await assert.rejects(
        () => Tools.extractAbstract('https://doi.org/10.1007/978-981-99-1549-1_15'),
        (error) => {
          assert.equal(error.name, 'ExtractAbstractError');
          assert.match(error.message, /Error: Page not found/);
          assert.equal(error.status, 404);
          assert.equal('retryAfter' in error, false);
          assert.equal('retryAfter' in error.toJson(), false);
          return true;
        }
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  [['7', 7], ['0', 0], ['Tue, 29 Dec 2026 12:00:00 GMT', undefined]].forEach(([header, retryAfter]) => {
    it(`should expose ${retryAfter} as the wait when the abstract extraction gives Retry-After ${header}`, async function () {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async () => Response.json(
        { name: 'RateLimitError', message: 'try again later', status: 503, outcome: 'rate_limited' },
        { status: 503, headers: { 'Retry-After': header } }
      );

      try {
        await assert.rejects(
          () => Tools.extractAbstract('https://arxiv.org/abs/2012.09491'),
          (error) => {
            assert.equal(error.name, 'ExtractAbstractError');
            assert.equal(error.status, 503);
            assert.equal(error.retryAfter, retryAfter);
            assert.equal(error.toJson().retryAfter, retryAfter);
            return true;
          }
        );
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });

  it('should check profile minimum requirements', async function () {
    const tools = this.superClient.tools;

    const profile = {
      id: '~User1',
      state: 'Active',
      content: {
        history: [{ position: 'PhD Student', institution: { name: 'MIT' } }],
        relations: [{ name: 'Jane Doe', relation: 'Advisor' }],
        expertise: [{ keywords: ['machine learning'] }],
        publications: [
          { id: 'note1', readers: ['everyone'] },
          { id: 'note2', readers: ['ICLR.cc/2023/Conference'] }
        ]
      }
    };

    // Required field set to false is skipped → true
    const profileNoContent = { id: '~User2', state: 'Blocked', content: {} };
    assert.equal(tools.checkProfileMinimumRequirements(profileNoContent, { relations: false }), true);

    // history: has entries → true
    assert.equal(tools.checkProfileMinimumRequirements(profile, { history: true }), true);

    // history: missing → false
    assert.equal(tools.checkProfileMinimumRequirements(profileNoContent, { history: true }), false);

    // history: empty array → false
    const profileEmptyHistory = { id: '~User2', content: { history: [] } };
    assert.equal(tools.checkProfileMinimumRequirements(profileEmptyHistory, { history: true }), false);
    
    // relations: missing → false
    assert.equal(tools.checkProfileMinimumRequirements(profileNoContent, { relations: true }), false);

    // relations: has entries → true
    assert.equal(tools.checkProfileMinimumRequirements(profile, { relations: true }), true);

    // relations: empty array → false
    const profileEmptyRelations = { id: '~User2', content: { relations: [] } };
    assert.equal(tools.checkProfileMinimumRequirements(profileEmptyRelations, { relations: true }), false);

    // expertise: has entries → true
    assert.equal(tools.checkProfileMinimumRequirements(profile, { expertise: true }), true);

    // expertise: missing → false
    assert.equal(tools.checkProfileMinimumRequirements(profileNoContent, { expertise: true }), false);

    // publications: has at least one public entry → true
    assert.equal(tools.checkProfileMinimumRequirements(profile, { publications: true }), true);

    // publications: empty array → false
    const profileNoPubs = { id: '~User2', content: { publications: [] } };
    assert.equal(tools.checkProfileMinimumRequirements(profileNoPubs, { publications: true }), false);

    // publications: missing from content → false
    assert.equal(tools.checkProfileMinimumRequirements(profileNoContent, { publications: true }), false);

    // active: state is active → true
    assert.equal(tools.checkProfileMinimumRequirements(profile, { active: true }), true);

    // active: state is not active → false
    assert.equal(tools.checkProfileMinimumRequirements(profileNoContent, { active: true }), false);

    // Multiple requirements: all met → true
    assert.equal(
      tools.checkProfileMinimumRequirements(profile, { relations: true, expertise: true, publications: true }),
      true
    );

    // Multiple requirements: one fails → false
    const profileMissingOnlyPubs = {
      id: '~User2',
      state: 'Active',
      content: {
        history: [{ position: 'PhD Student', institution: { name: 'MIT' } }],
        relations: [{ name: 'Jane Doe', relation: 'Advisor' }],
        expertise: [{ keywords: ['nlp'] }],
        publications: []
      }
    };
    assert.equal(
      tools.checkProfileMinimumRequirements(profileMissingOnlyPubs, { history: true, relations: true, expertise: true, publications: true, active: true }),
      false
    );

    // Unknown key is ignored → true regardless of whether it exists in profile.content
    assert.equal(tools.checkProfileMinimumRequirements(profileNoContent, { foo: true }), true);
    assert.equal(tools.checkProfileMinimumRequirements(profileNoContent, { foo: false }), true);
  });
}
);

describe('Rate Limit Handling', function () {
  it('should retry on 429 and succeed after rate limit clears', async function () {
    const client = new OpenReviewClient('http://localhost:3001');

    const originalFetch = globalThis.fetch;
    let callCount = 0;

    globalThis.fetch = async () => {
      callCount++;
      if (callCount <= 2) {
        return new Response(
          JSON.stringify({ name: 'RateLimitError', message: 'Too many requests', status: 429 }),
          { status: 429, headers: { 'Retry-After': '0' } }
        );
      }
      return new Response(
        JSON.stringify({ notes: [{ id: 'test-note' }], count: 1 }),
        { status: 200 }
      );
    };

    try {
      const result = await client.getNotes({ id: 'test-note' });
      assert.equal(result.error, null);
      assert.equal(result.notes.length, 1);
      assert.equal(callCount, 3);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('should exhaust retries and return error when throwErrors is false', async function () {
    const client = new OpenReviewClient('http://localhost:3001', { maxRetries: 2 });

    const originalFetch = globalThis.fetch;
    let callCount = 0;

    globalThis.fetch = async () => {
      callCount++;
      return new Response(
        JSON.stringify({ name: 'RateLimitError', message: 'Too many requests', status: 429 }),
        { status: 429, headers: { 'Retry-After': '0' } }
      );
    };

    try {
      const result = await client.getNotes({ id: 'test-note' });
      assert.equal(result.error.name, 'RateLimitError');
      assert.equal(result.error.status, 429);
      assert.equal(callCount, 3);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('should exhaust retries and throw when throwErrors is true', async function () {
    const client = new OpenReviewClient('http://localhost:3001', {
      throwErrors: true, maxRetries: 1
    });

    const originalFetch = globalThis.fetch;
    let callCount = 0;

    globalThis.fetch = async () => {
      callCount++;
      return new Response(
        JSON.stringify({ name: 'RateLimitError', message: 'Too many requests', status: 429 }),
        { status: 429, headers: { 'Retry-After': '0' } }
      );
    };

    try {
      await assert.rejects(
        () => client.getNotes({ id: 'test-note' }),
        (error) => {
          assert.equal(error.name, 'RateLimitError');
          assert.equal(error.status, 429);
          return true;
        }
      );
      assert.equal(callCount, 2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('should respect Retry-After header', async function () {
    const client = new OpenReviewClient('http://localhost:3001', { maxRetries: 1 });

    const originalFetch = globalThis.fetch;
    const timestamps = [];

    globalThis.fetch = async () => {
      timestamps.push(Date.now());
      if (timestamps.length === 1) {
        return new Response(
          JSON.stringify({ name: 'RateLimitError', message: 'Too many requests', status: 429 }),
          { status: 429, headers: { 'Retry-After': '1' } }
        );
      }
      return new Response(
        JSON.stringify({ notes: [], count: 0 }),
        { status: 200 }
      );
    };

    try {
      await client.getNotes({ id: 'test-note' });
      const elapsed = timestamps[1] - timestamps[0];
      assert.ok(elapsed >= 900, `Expected at least 900ms delay, got ${elapsed}ms`);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('should not retry on non-429 errors', async function () {
    const client = new OpenReviewClient('http://localhost:3001');

    const originalFetch = globalThis.fetch;
    let callCount = 0;

    globalThis.fetch = async () => {
      callCount++;
      return new Response(
        JSON.stringify({ name: 'NotFoundError', message: 'Not found', status: 404 }),
        { status: 404 }
      );
    };

    try {
      const result = await client.getNotes({ id: 'missing' });
      assert.equal(callCount, 1);
      assert.equal(result.error.status, 404);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('ACL Anthology conversion', function () {
  const aclRecord = {
    id: '2023.acl-long.48',
    bibkey: 'mccallum-etal-2023-example',
    title: 'An Example Paper',
    abstract: 'We present an example.',
    authors: [
      { first: 'Andrew', last: 'McCallum', full: 'Andrew McCallum', id: 'andrew-mccallum' },
      { first: 'Anna', last: 'Rogers', full: 'Anna Rogers', id: 'anna-rogers' }
    ],
    year: '2023',
    month: 'July',
    venueIds: [ 'acl' ],
    venueAcronyms: [ 'ACL' ],
    booktitle: 'Proceedings of the 61st Annual Meeting of the Association for Computational Linguistics',
    publisher: 'Association for Computational Linguistics',
    address: 'Toronto, Canada',
    pages: '352-360',
    doi: '10.18653/v1/2023.acl-long.48',
    url: 'https://aclanthology.org/2023.acl-long.48/',
    pdf: 'https://aclanthology.org/2023.acl-long.48.pdf',
    bibtex: '@inproceedings{mccallum-etal-2023-example}'
  };

  it('should convert an ACL Anthology record to a note', function () {
    const expectedNote = {
      externalId: 'acl:2023.acl-long.48',
      pdate: Date.UTC(2023, 6, 1),
      content: {
        title: { value: 'An Example Paper' },
        authors: {
          value: [
            { fullname: 'Andrew McCallum', username: 'https://aclanthology.org/people/andrew-mccallum/' },
            { fullname: 'Anna Rogers', username: 'https://aclanthology.org/people/anna-rogers/' }
          ]
        },
        abstract: { value: 'We present an example.' },
        _bibtex: { value: '@inproceedings{mccallum-etal-2023-example}' },
        venue: { value: 'ACL 2023' },
        html: { value: 'https://aclanthology.org/2023.acl-long.48/' },
        pdf: { value: 'https://aclanthology.org/2023.acl-long.48.pdf' }
      }
    };

    assert.deepStrictEqual(Tools.convertACLJsonToNote(aclRecord), expectedNote);
  });

  it('should use the OpenReview profile id when the Anthology has one for an author', function () {
    const record = {
      ...aclRecord,
      authors: [
        { first: 'Andrew', last: 'McCallum', full: 'Andrew McCallum', id: 'andrew-mccallum', openreview: '~Andrew_McCallum1' },
        { first: 'Anna', last: 'Rogers', full: 'Anna Rogers', id: 'anna-rogers' }
      ]
    };

    const note = Tools.convertACLJsonToNote(record);

    assert.deepStrictEqual(note.content.authors.value, [
      { fullname: 'Andrew McCallum', username: '~Andrew_McCallum1' },
      { fullname: 'Anna Rogers', username: 'https://aclanthology.org/people/anna-rogers/' }
    ]);
  });

  it('should leave the username empty when an author has no id', function () {
    const record = { ...aclRecord, authors: [ { full: 'Andrew McCallum', last: 'McCallum' } ] };

    const note = Tools.convertACLJsonToNote(record);

    assert.deepStrictEqual(note.content.authors.value, [
      { fullname: 'Andrew McCallum', username: '' }
    ]);
  });

  it('should name the venue by its acronym and year rather than the volume title', function () {
    const record = { ...aclRecord, venueAcronyms: [ 'CL' ], journal: 'Computational Linguistics' };

    assert.strictEqual(Tools.convertACLJsonToNote(record).content.venue.value, 'CL 2023');
  });

  it('should fall back to the journal title when the Anthology gives no venue acronym', function () {
    const record = { ...aclRecord, venueAcronyms: undefined, journal: 'Computational Linguistics' };

    assert.strictEqual(Tools.convertACLJsonToNote(record).content.venue.value, 'Computational Linguistics');
  });

  it('should fall back to the volume title when there is no acronym and no journal', function () {
    const record = { ...aclRecord, venueAcronyms: undefined };

    assert.strictEqual(
      Tools.convertACLJsonToNote(record).content.venue.value,
      'Proceedings of the 61st Annual Meeting of the Association for Computational Linguistics');
  });

  it('should leave out metadata the Anthology does not have', function () {
    const record = {
      id: '2023.acl-long.48',
      title: 'An Example Paper',
      authors: [ { full: 'Andrew McCallum', last: 'McCallum', id: 'andrew-mccallum' } ],
      year: '2023',
      url: 'https://aclanthology.org/2023.acl-long.48/'
    };

    const note = Tools.convertACLJsonToNote(record);

    assert.strictEqual('abstract' in note.content, false);
    assert.strictEqual('pdf' in note.content, false);
    assert.strictEqual('_bibtex' in note.content, false);
    assert.strictEqual('venue' in note.content, false);
  });

  it('should date a paper the Anthology gives no month for at the end of its year', function () {
    const record = { ...aclRecord, month: undefined };

    assert.strictEqual(Tools.convertACLJsonToNote(record).pdate, Date.UTC(2023, 11, 31));
  });

  it('should read a month given as a range or as a number', function () {
    assert.strictEqual(Tools.convertACLJsonToNote({ ...aclRecord, month: 'June-July' }).pdate, Date.UTC(2023, 5, 1));
    assert.strictEqual(Tools.convertACLJsonToNote({ ...aclRecord, month: '11' }).pdate, Date.UTC(2023, 10, 1));
  });
});

describe('DBLP conversion', function () {
  const articleXml = fields => `<article key="j/a/1"><author>Jo Smith</author>${fields}</article>`;

  const assertTitle = (titleXml, expectedTitle) => {
    const { content } = Tools.convertDblpXmlToNote(articleXml(titleXml));
    assert.strictEqual(content.title.value, expectedTitle);
    assert(content._bibtex.value.includes(`\n  title={${expectedTitle}}`), content._bibtex.value);
  };

  it('should keep the text inside inline tags of a title', function () {
    assertTitle('<title>On <i>k</i>-Means.</title>', 'On k-Means');
    assertTitle('<title>The L<sub>0</sub> Project?</title>', 'The L0 Project?');
    assertTitle('<title><i>k</i>-Means Clustering</title>', 'k-Means Clustering');
    assertTitle('<title>A <i>b <sup>2</sup></i> c</title>', 'A b 2 c');
    assertTitle('<title><i>Quo vadis</i></title>', 'Quo vadis');
    assertTitle('<title><i>k</i> <i>Means</i></title>', 'k Means');
  });

  it('should keep number-like values as DBLP wrote them', function () {
    assertTitle('<title>1984</title>', '1984');

    const { content } = Tools.convertDblpXmlToNote(articleXml('<title>T</title><volume>0</volume><number>007</number><pages>1.10</pages>'));
    assert(content._bibtex.value.includes('\n  volume={0},\n  number={007},\n  pages={1.10}\n'), content._bibtex.value);
  });

  it('should turn line breaks into a space and keep other whitespace', function () {
    assertTitle('<title>\n  Learning\n    to <i>rank\r\n</i>papers.\n</title>', 'Learning to rank papers');
    assertTitle('<title>Two  spaces and\u00a0a non-breaking one</title>', 'Two  spaces and\u00a0a non-breaking one');
  });

  it('should decode entities in a title with or without tags', function () {
    assertTitle('<title>P &amp; Q: a &lt; b &gt; c</title>', 'P & Q: a < b > c');
    assertTitle('<title>P &amp; <i>Q</i>: a &lt; b &gt; <sub>c</sub></title>', 'P & Q: a < b > c');
    assertTitle('<title>The &amp;lt; entity</title>', 'The &lt; entity');
  });

  it('should read a title element that has an attribute', function () {
    assertTitle('<title bibtex="x">On <i>k</i>-Means.</title>', 'On k-Means');
  });

  it('should keep the text inside inline tags of the other fields', function () {
    const { content } = Tools.convertDblpXmlToNote(
      '<article key="j/a/1"><author>Jo <i>van</i> Smith 0001</author><title>T</title><year>2019</year><journal>J. <i>K</i>-Theory</journal></article>'
    );
    assert.deepStrictEqual(content.authors.value, [ 'Jo van Smith' ]);
    assert.strictEqual(content.venue.value, 'J. K-Theory 2019');
    assert(content._bibtex.value.includes('\n  author={Jo van Smith},'), content._bibtex.value);
    assert(content._bibtex.value.includes('\n  journal={J. K-Theory}\n'), content._bibtex.value);
  });

  it('should keep an author name made only of digits', function () {
    const { content } = Tools.convertDblpXmlToNote('<article key="j/a/1"><author>1984</author><author>Jo Smith</author><title>T</title></article>');
    assert.deepStrictEqual(content.authors.value, [ '1984', 'Jo Smith' ]);
    assert.deepStrictEqual(content.authorids.value, [ '', '' ]);
  });

  it('should use the first value of a repeated field', function () {
    const { content } = Tools.convertDblpXmlToNote(articleXml(
      '<title>First</title><title>Second</title><year>2019</year><journal>J</journal><journal>K</journal><ee>https://a.org/1.pdf</ee><ee>https://b.org/2</ee>'
    ));
    assert.strictEqual(content.title.value, 'First');
    assert.strictEqual(content.venue.value, 'J 2019');
    assert.strictEqual(content.pdf.value, 'https://a.org/1.pdf');
    assert.strictEqual('html' in content, false);
  });

  it('should leave a missing or empty title out of the bibtex', function () {
    const missing = Tools.convertDblpXmlToNote(articleXml(''));
    assert.strictEqual(missing.content.title.value, undefined);
    assert.strictEqual(missing.content._bibtex.value.includes('title='), false);

    const empty = Tools.convertDblpXmlToNote(articleXml('<title></title>'));
    assert.strictEqual(empty.content.title.value, '');
    assert.strictEqual(empty.content._bibtex.value.includes('title='), false);
  });

  it('should reject xml that has no DBLP record with data', function () {
    for (const xml of [ '', 'not xml', '<article', '<foo/>', '<foo key="a/b"><title>T</title></foo>', '<article/>', '<article></article>', '<article>\n</article>' ]) {
      assert.throws(() => Tools.convertDblpXmlToNote(xml), { message: 'Something went wrong parsing the dblp xml' }, xml);
    }
  });

  it('should trim the key and publtype attributes', function () {
    const { externalId, content } = Tools.convertDblpXmlToNote('<article key=" j/a/1 " publtype=" informal "><title>T</title></article>');
    assert.strictEqual(externalId, 'dblp:j/a/1');
    assert.strictEqual(content.venueid.value, 'dblp.org/j/A');
    assert(content._bibtex.value.startsWith('@article{DBLP:j/a/1,\n  publtype={informal},\n'), content._bibtex.value);
  });

  it('should read the month, chapter, isbn and school', function () {
    const { cdate, content } = Tools.convertDblpXmlToNote(articleXml(
      '<title>T</title><year>2019</year><month>May</month><chapter>3</chapter><isbn>978-0-00-000000-2</isbn><school>MIT</school>'
    ));
    assert.strictEqual(new Date(cdate).getMonth(), 4);
    assert.strictEqual(new Date(cdate).getFullYear(), 2019);
    for (const field of [ 'month={May}', 'chapter={3}', 'isbn={978-0-00-000000-2}', 'school={MIT}' ]) {
      assert(content._bibtex.value.includes(`\n  ${field}`), content._bibtex.value);
    }
  });

  it('should convert a record that follows an xml declaration', function () {
    const { externalId, content } = Tools.convertDblpXmlToNote(`<?xml version="1.0"?>\n${articleXml('<title>T</title>')}`);
    assert.strictEqual(externalId, 'dblp:j/a/1');
    assert.strictEqual(content.title.value, 'T');
  });

  it('should convert a record that has no key', function () {
    for (const xml of [ '<article><title>T</title></article>', '<article mdate="2019-01-01"><title>T</title></article>' ]) {
      const { content } = Tools.convertDblpXmlToNote(xml);
      assert.strictEqual(content.title.value, 'T');
      assert.strictEqual('venueid' in content, false);
    }
  });

  it('should convert a record that has only attributes', function () {
    const { externalId, content } = Tools.convertDblpXmlToNote('<article key="j/a/1"/>');
    assert.strictEqual(externalId, 'dblp:j/a/1');
    assert.deepStrictEqual(content.authors.value, []);
  });

  it('should remove line breaks and outer whitespace from author names', function () {
    const { content } = Tools.convertDblpXmlToNote('<article key="j/a/1"><author>\n Jo Smith 0001\n</author><author>Li\n Wang</author><title>T</title></article>');
    assert.deepStrictEqual(content.authors.value, [ 'Jo Smith', 'Li Wang' ]);
    assert(content._bibtex.value.includes('\n  author={Jo Smith and Li Wang},'), content._bibtex.value);
  });
});
