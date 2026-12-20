# pragma version 0.4.3
# pragma nonreentrancy on

# PR numbers are scoped to the repository of this issue. Choice 0 rejects all.
event Funded:
    actor: indexed(address)
    amount: uint256

event Submitted:
    actor: indexed(address)
    pr: indexed(uint256)
    sha: bytes20

event Replaced:
    actor: indexed(address)
    previous: indexed(uint256)
    pr: indexed(uint256)
    sha: bytes20

event CommitUpdated:
    actor: indexed(address)
    pr: indexed(uint256)
    sha: bytes20

event Retracted:
    actor: indexed(address)
    pr: indexed(uint256)
    sha: bytes20

event Voted:
    actor: indexed(address)
    pr: indexed(uint256)
    amount: uint256

event Withdrawn:
    actor: indexed(address)
    amount: uint256

event Refunded:
    actor: indexed(address)
    amount: uint256

interface Bounty:
    def initialize(url: String[240]): nonpayable

event Created:
    bounty: indexed(address)
    creator: indexed(address)
    metadata: String[8192]

factory: public(immutable(address))
count: public(uint256)
projects: public(HashMap[uint256, address])
created_at: public(HashMap[address, uint256])
issue: public(String[240])
deadline: public(uint256)
vote_end: public(uint256)
raised: public(uint256)
pledge: public(HashMap[address, uint256])
author: public(HashMap[uint256, address])
active_pr: public(HashMap[address, uint256])
commit_sha: public(HashMap[uint256, bytes20])
voted: public(HashMap[address, bool])
votes: public(HashMap[uint256, uint256])
winner: public(uint256)
paid: public(uint256)
returned: public(uint256)

@deploy
def __init__(url: String[240]):
    factory = self
    # Empty URL deploys the registry. Standalone local fixtures retain their old schedule.
    if len(url) > 0:
        self.issue = url
        self.deadline = block.timestamp + 14 * 86400
        self.vote_end = self.deadline + 3 * 86400

@external
def create(url: String[240], metadata: String[8192]) -> address:
    assert self == factory and self.deadline == 0, "factory only"
    assert len(url) > 0 and len(metadata) > 0, "missing project"
    bounty: address = create_minimal_proxy_to(self)
    extcall Bounty(bounty).initialize(url)
    self.count += 1
    self.projects[self.count] = bounty
    self.created_at[bounty] = block.number
    log Created(bounty=bounty, creator=msg.sender, metadata=metadata)
    return bounty

@external
def initialize(url: String[240]):
    assert msg.sender == factory and self != factory and self.deadline == 0, "factory only"
    self.issue = url
    self.deadline = block.timestamp + 300
    self.vote_end = self.deadline + 180

@external
@payable
def fund():
    assert block.timestamp < self.deadline, "funding closed"
    assert msg.value > 0, "empty pledge"
    assert self.active_pr[msg.sender] == 0, "developer cannot fund"
    self.pledge[msg.sender] += msg.value
    self.raised += msg.value
    log Funded(actor=msg.sender, amount=msg.value)

# All paths that change a candidate close at the same block timestamp.
@internal
def _register(pr: uint256, sha: bytes20):
    assert block.timestamp < self.deadline, "submission closed"
    assert self.pledge[msg.sender] == 0, "sponsor cannot submit"
    assert pr > 0 and self.author[pr] == empty(address), "invalid or duplicate PR"
    assert sha != empty(bytes20), "empty SHA"
    self.author[pr] = msg.sender
    self.active_pr[msg.sender] = pr
    self.commit_sha[pr] = sha

@internal
def _check_owner(pr: uint256):
    assert block.timestamp < self.deadline, "submission closed"
    assert pr != 0 and self.active_pr[msg.sender] == pr, "not active author"

@internal
def _clear(pr: uint256):
    self.author[pr] = empty(address)
    self.commit_sha[pr] = empty(bytes20)
    self.active_pr[msg.sender] = 0

@external
def submit(pr: uint256, sha: bytes20):
    assert block.timestamp < self.deadline, "submission closed"
    assert self.active_pr[msg.sender] == 0, "one active PR"
    self._register(pr, sha)
    log Submitted(actor=msg.sender, pr=pr, sha=sha)

@external
def updatePR(previous: uint256, pr: uint256, sha: bytes20):
    self._check_owner(previous)
    assert previous != pr, "same PR"
    self._clear(previous)
    self._register(pr, sha)
    log Replaced(actor=msg.sender, previous=previous, pr=pr, sha=sha)

@external
def updateCommit(pr: uint256, sha: bytes20):
    self._check_owner(pr)
    assert sha != empty(bytes20), "empty SHA"
    assert sha != self.commit_sha[pr], "unchanged SHA"
    self.commit_sha[pr] = sha
    log CommitUpdated(actor=msg.sender, pr=pr, sha=sha)

@external
def withdrawPR(pr: uint256):
    self._check_owner(pr)
    log Retracted(actor=msg.sender, pr=pr, sha=self.commit_sha[pr])
    self._clear(pr)

@external
def vote(pr: uint256):
    assert block.timestamp >= self.deadline and block.timestamp < self.vote_end, "outside voting"
    assert self.winner == 0, "already won"
    assert pr == 0 or self.author[pr] != empty(address), "unknown PR"
    weight: uint256 = self.pledge[msg.sender]
    assert weight > 0, "not a sponsor"
    assert not self.voted[msg.sender], "already voted"
    self.voted[msg.sender] = True
    self.votes[pr] += weight
    # The denominator includes abstentions and rejections. Exactly half cannot win.
    if pr != 0 and self.votes[pr] > self.raised // 2:
        self.winner = pr
    log Voted(actor=msg.sender, pr=pr, amount=weight)

@external
def withdraw():
    assert self.winner != 0 and self.author[self.winner] == msg.sender, "winner only"
    assert self.paid == 0, "already withdrawn"
    self.paid = self.raised
    raw_call(msg.sender, b"", value=self.paid)
    log Withdrawn(actor=msg.sender, amount=self.paid)

@external
def refund():
    assert block.timestamp >= self.vote_end and self.winner == 0, "refund unavailable"
    amount: uint256 = self.pledge[msg.sender]
    assert amount > 0, "no refund"
    self.pledge[msg.sender] = 0
    self.returned += amount
    raw_call(msg.sender, b"", value=amount)
    log Refunded(actor=msg.sender, amount=amount)
