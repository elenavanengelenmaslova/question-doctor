permit(
  principal == AgentCore::IamEntity::"arn:aws:sts::${AWS::AccountId}:assumed-role/questiondoctor-harness-role",
  action == AgentCore::Action::"revalidate___revalidate_corrected_question",
  resource == AgentCore::Gateway::"${ToolGateway.GatewayArn}"
);
