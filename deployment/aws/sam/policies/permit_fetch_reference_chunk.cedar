permit(
  principal == AgentCore::IamEntity::"arn:aws:sts::${AWS::AccountId}:assumed-role/questiondoctor-harness-role",
  action == AgentCore::Action::"fetch___fetch_reference_chunk",
  resource == AgentCore::Gateway::"${ToolGateway.GatewayArn}"
);
