# pragma version 0.4.3
# One instance per issue. ETH amounts are in wei.
# pragma nonreentrancy on

event Funded:
    sponsor: indexed(address)
    amount: uint256

event Submitted:
    pull_request: String[240]

event Approved:
    sponsor: indexed(address)
    amount: uint256

event Withdrawn:
    amount: uint256

event Refunded:
    sponsor: indexed(address)
    amount: uint256

maintainer: public(immutable(address))
deadline: public(immutable(uint256))
issue: public(immutable(String[240]))
pull_request: public(String[240])
pledge: public(HashMap[address, uint256])
raised: public(uint256)
claimable: public(uint256)
paid: public(uint256)
returned: public(uint256)

@deploy
def __init__(url: String[240], recipient: address, end: uint256):
    assert len(url) > 0 and recipient != empty(address)
    assert end > block.timestamp
    issue = url
    maintainer = recipient
    deadline = end

@external
@payable
def fund():
    assert block.timestamp < deadline, "closed"
    assert msg.sender != maintainer and msg.value > 0, "invalid pledge"
    self.pledge[msg.sender] += msg.value
    self.raised += msg.value
    log Funded(sponsor=msg.sender, amount=msg.value)

@external
def submit(pr: String[240]):
    assert msg.sender == maintainer, "maintainer only"
    assert block.timestamp < deadline, "closed"
    assert len(pr) > 0 and len(self.pull_request) == 0, "invalid submission"
    self.pull_request = pr
    log Submitted(pull_request=pr)

@external
def approveWork():
    assert block.timestamp < deadline, "closed"
    assert len(self.pull_request) > 0, "not submitted"
    amount: uint256 = self.pledge[msg.sender]
    assert amount > 0, "no pledge"
    self.pledge[msg.sender] = 0
    self.claimable += amount
    log Approved(sponsor=msg.sender, amount=amount)

@external
def withdraw():
    assert msg.sender == maintainer, "maintainer only"
    amount: uint256 = self.claimable
    assert amount > 0, "nothing to withdraw"
    self.claimable = 0
    self.paid += amount
    raw_call(maintainer, b"", value=amount)
    log Withdrawn(amount=amount)

@external
def refund():
    assert block.timestamp >= deadline, "still open"
    amount: uint256 = self.pledge[msg.sender]
    assert amount > 0, "no refund"
    self.pledge[msg.sender] = 0
    self.returned += amount
    raw_call(msg.sender, b"", value=amount)
    log Refunded(sponsor=msg.sender, amount=amount)
